'use client';
import { useState } from 'react';
import { documentFile, download } from '@/lib/api';
import { inr } from '@/lib/format';
import { useAction } from '@/lib/useApi';
import { Button, Modal, ErrorText } from './ui';

export function ShareQuote({ quote, version, path }: { quote: any; version: any; path: string }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [premium, setPremium] = useState(true);
  const act = useAction();
  const buyer = version.buyerSnapshot;
  const digits = buyer.phone.replace(/\D/g, '');
  const mobile = digits.length === 10 ? '91' + digits : digits;
  const title = quote.number + ' v' + version.version;
  const message = `Hello ${buyer.name}, your ${version.systemSizeKw} kW quotation ${title} from ${version.sellerSnapshot.name} totals ${inr(version.total)} including GST. Please review the attached proposal and let us know if you have questions.`;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        WhatsApp & download
      </Button>
      {open && (
        <Modal title="Share quotation" onClose={() => setOpen(false)}>
          <div className="space-y-4 text-sm">
            <p className="rounded-lg bg-tint p-3">{message}</p>
            <label className="flex gap-2">
              <input
                type="checkbox"
                disabled={act.busy}
                checked={premium}
                onChange={(e) => {
                  setPremium(e.target.checked);
                  setFile(undefined);
                }}
              />{' '}
              Include branded proposal cover
            </label>
            {!file ? (
              <Button
                disabled={act.busy}
                onClick={() =>
                  act.run(async () => {
                    setFile(
                      await documentFile(
                        path + (premium ? '?template=premium' : ''),
                        (premium ? 'Proposal_' : 'Quote_') + title,
                      ),
                    );
                  })
                }
              >
                {act.busy ? 'Preparing…' : 'Prepare PDF'}
              </Button>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {navigator.canShare?.({ files: [file] }) && (
                    <Button onClick={() => act.run(() => navigator.share({ files: [file], text: message }))}>
                      Share PDF via…
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => download(file, file.name)}>
                    Download PDF
                  </Button>
                  <a
                    href={'https://wa.me/' + mobile + '?text=' + encodeURIComponent(message)}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md bg-emerald-700 p-2.5 font-medium text-white"
                  >
                    Open WhatsApp
                  </a>
                </div>
                <p className="text-muted">
                  Choose WhatsApp in your device’s share menu to send the file. On desktop, download the PDF and attach it in
                  WhatsApp before sending to {buyer.phone}. The chat link only fills the message.
                </p>
              </>
            )}
            <ErrorText>{act.error}</ErrorText>
          </div>
        </Modal>
      )}
    </>
  );
}
