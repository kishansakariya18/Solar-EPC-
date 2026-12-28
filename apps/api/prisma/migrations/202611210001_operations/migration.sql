-- CreateEnum
CREATE TYPE "LeadStage" AS ENUM ('NEW', 'CONTACTED', 'SURVEY', 'QUOTED', 'NEGOTIATION', 'WON', 'LOST');

-- AlterTable
ALTER TABLE "QuotationVersion" ADD COLUMN     "installedKw" DECIMAL(10,3),
ADD COLUMN     "lumpSum" BOOLEAN,
ADD COLUMN     "validUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "QuotationLine" ADD COLUMN     "category" "ProductCategory";

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "engineer" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "targetDate" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ProductCost" (
    "productId" TEXT NOT NULL,
    "price" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "ProductCost_pkey" PRIMARY KEY ("productId")
);

-- CreateTable
CREATE TABLE "QuoteCost" (
    "versionId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "missing" INTEGER NOT NULL,

    CONSTRAINT "QuoteCost_pkey" PRIMARY KEY ("versionId")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "customerId" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "source" TEXT,
    "owner" TEXT,
    "stage" "LeadStage" NOT NULL DEFAULT 'NEW',
    "followUp" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "projectId" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "serial" TEXT,
    "reference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lead_companyId_followUp_idx" ON "Lead"("companyId", "followUp");

-- CreateIndex
CREATE INDEX "StockMovement_companyId_productId_serial_idx" ON "StockMovement"("companyId", "productId", "serial");

-- AddForeignKey
ALTER TABLE "ProductCost" ADD CONSTRAINT "ProductCost_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteCost" ADD CONSTRAINT "QuoteCost_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "QuotationVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Earlier versions had only the shared expiry and live product category available.
UPDATE "QuotationVersion" v SET "validUntil" = q."validUntil" FROM "Quotation" q WHERE q.id = v."quotationId";
UPDATE "QuotationLine" l SET category = p.category FROM "Product" p WHERE p.id = l."productId";
