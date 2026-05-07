-- CreateEnum
CREATE TYPE "ClassifiedSourceType" AS ENUM ('whatsapp_group', 'manual', 'import_file');

-- CreateEnum
CREATE TYPE "ClassifiedStatus" AS ENUM ('draft', 'pending_review', 'approved', 'rejected', 'duplicate', 'expired');

-- CreateEnum
CREATE TYPE "ClassifiedDestinationKind" AS ENUM ('connect2kehilla', 'crown_heights_groups', 'internal_review');

-- CreateEnum
CREATE TYPE "ClassifiedDestinationStatus" AS ENUM ('pending_review', 'approved', 'skipped', 'published', 'failed');

-- CreateTable
CREATE TABLE "ClassifiedSourceGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sourceType" "ClassifiedSourceType" NOT NULL DEFAULT 'whatsapp_group',
    "category" TEXT,
    "locationDefault" TEXT,
    "state" TEXT,
    "rules" JSONB,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassifiedSourceGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassifiedItem" (
    "id" TEXT NOT NULL,
    "sourceGroupId" TEXT,
    "sourceGroupName" TEXT,
    "sourceExternalId" TEXT,
    "sourceMessageAt" TIMESTAMP(3),
    "importedFrom" TEXT,
    "category" TEXT NOT NULL,
    "title" TEXT,
    "originalText" TEXT NOT NULL,
    "publicText" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "contactName" TEXT,
    "price" TEXT,
    "area" TEXT,
    "zipCode" TEXT,
    "state" TEXT,
    "language" TEXT,
    "contentFingerprint" TEXT NOT NULL,
    "status" "ClassifiedStatus" NOT NULL DEFAULT 'pending_review',
    "reviewMode" BOOLEAN NOT NULL DEFAULT true,
    "moderationFlags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rejectionReason" TEXT,
    "expiresAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "approvedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "rawPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassifiedItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassifiedMedia" (
    "id" TEXT NOT NULL,
    "classifiedItemId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "localPath" TEXT,
    "fileHash" TEXT,
    "caption" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "sizeBytes" INTEGER,
    "approvedForCrownHeightsGroups" BOOLEAN NOT NULL DEFAULT false,
    "blockedForConnect2Kehilla" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassifiedMedia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassifiedDestination" (
    "id" TEXT NOT NULL,
    "classifiedItemId" TEXT NOT NULL,
    "kind" "ClassifiedDestinationKind" NOT NULL,
    "status" "ClassifiedDestinationStatus" NOT NULL DEFAULT 'pending_review',
    "mediaPolicy" TEXT NOT NULL DEFAULT 'text_only',
    "destinationKey" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "externalId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassifiedDestination_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassifiedEvent" (
    "id" TEXT NOT NULL,
    "classifiedItemId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "note" TEXT,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassifiedEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClassifiedSourceGroup_name_key" ON "ClassifiedSourceGroup"("name");

-- CreateIndex
CREATE INDEX "ClassifiedSourceGroup_category_idx" ON "ClassifiedSourceGroup"("category");

-- CreateIndex
CREATE INDEX "ClassifiedSourceGroup_enabled_idx" ON "ClassifiedSourceGroup"("enabled");

-- CreateIndex
CREATE UNIQUE INDEX "ClassifiedItem_contentFingerprint_key" ON "ClassifiedItem"("contentFingerprint");

-- CreateIndex
CREATE INDEX "ClassifiedItem_status_category_createdAt_idx" ON "ClassifiedItem"("status", "category", "createdAt");

-- CreateIndex
CREATE INDEX "ClassifiedItem_sourceGroupName_idx" ON "ClassifiedItem"("sourceGroupName");

-- CreateIndex
CREATE INDEX "ClassifiedItem_area_idx" ON "ClassifiedItem"("area");

-- CreateIndex
CREATE INDEX "ClassifiedItem_expiresAt_idx" ON "ClassifiedItem"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClassifiedItem_sourceGroupId_sourceExternalId_key" ON "ClassifiedItem"("sourceGroupId", "sourceExternalId");

-- CreateIndex
CREATE INDEX "ClassifiedMedia_classifiedItemId_idx" ON "ClassifiedMedia"("classifiedItemId");

-- CreateIndex
CREATE INDEX "ClassifiedMedia_type_idx" ON "ClassifiedMedia"("type");

-- CreateIndex
CREATE INDEX "ClassifiedMedia_approvedForCrownHeightsGroups_idx" ON "ClassifiedMedia"("approvedForCrownHeightsGroups");

-- CreateIndex
CREATE INDEX "ClassifiedDestination_kind_status_idx" ON "ClassifiedDestination"("kind", "status");

-- CreateIndex
CREATE INDEX "ClassifiedDestination_scheduledFor_idx" ON "ClassifiedDestination"("scheduledFor");

-- CreateIndex
CREATE UNIQUE INDEX "ClassifiedDestination_classifiedItemId_kind_destinationKey_key" ON "ClassifiedDestination"("classifiedItemId", "kind", "destinationKey");

-- CreateIndex
CREATE INDEX "ClassifiedEvent_classifiedItemId_idx" ON "ClassifiedEvent"("classifiedItemId");

-- CreateIndex
CREATE INDEX "ClassifiedEvent_type_idx" ON "ClassifiedEvent"("type");

-- CreateIndex
CREATE INDEX "ClassifiedEvent_createdAt_idx" ON "ClassifiedEvent"("createdAt");

-- AddForeignKey
ALTER TABLE "ClassifiedItem" ADD CONSTRAINT "ClassifiedItem_sourceGroupId_fkey" FOREIGN KEY ("sourceGroupId") REFERENCES "ClassifiedSourceGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassifiedMedia" ADD CONSTRAINT "ClassifiedMedia_classifiedItemId_fkey" FOREIGN KEY ("classifiedItemId") REFERENCES "ClassifiedItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassifiedDestination" ADD CONSTRAINT "ClassifiedDestination_classifiedItemId_fkey" FOREIGN KEY ("classifiedItemId") REFERENCES "ClassifiedItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassifiedEvent" ADD CONSTRAINT "ClassifiedEvent_classifiedItemId_fkey" FOREIGN KEY ("classifiedItemId") REFERENCES "ClassifiedItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

