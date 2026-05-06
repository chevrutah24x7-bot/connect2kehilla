-- Connect2Kehilla Jewish News Digest MVP

-- Subscription scope support (keeps existing rows compatible)
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "scopeKey" TEXT NOT NULL DEFAULT 'global';

DROP INDEX IF EXISTS "Subscription_userId_topic_key";
CREATE UNIQUE INDEX IF NOT EXISTS "Subscription_userId_topic_scopeKey_key" ON "Subscription"("userId", "topic", "scopeKey");
CREATE INDEX IF NOT EXISTS "Subscription_scopeKey_idx" ON "Subscription"("scopeKey");

-- News enums
DO $$ BEGIN
  CREATE TYPE "NewsSourceType" AS ENUM ('telegram_channel', 'x_account', 'rss', 'website', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "NewsSourceReliability" AS ENUM ('official', 'community', 'news', 'opinion', 'unknown');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "NewsItemStatus" AS ENUM ('candidate', 'needs_confirmation', 'pending_review', 'approved', 'rejected', 'duplicate', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "NewsPriority" AS ENUM ('low', 'normal', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "NewsSource" (
  "id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "type" "NewsSourceType" NOT NULL,
  "handle" TEXT,
  "url" TEXT,
  "defaultCategory" TEXT,
  "sourceReliability" "NewsSourceReliability" NOT NULL DEFAULT 'unknown',
  "allowAutoIngest" BOOLEAN NOT NULL DEFAULT false,
  "requiresConfirmation" BOOLEAN NOT NULL DEFAULT true,
  "disallowAds" BOOLEAN NOT NULL DEFAULT true,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NewsSource_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NewsItem" (
  "id" TEXT NOT NULL,
  "sourceId" TEXT,
  "sourceLabel" TEXT NOT NULL,
  "sourceType" TEXT,
  "sourceUrl" TEXT,
  "sourceExternalId" TEXT,
  "sourcePublishedAt" TIMESTAMP(3),
  "category" TEXT NOT NULL,
  "zipCode" TEXT,
  "area" TEXT,
  "title" TEXT,
  "summary" TEXT NOT NULL,
  "originalTextHash" TEXT,
  "contentFingerprint" TEXT NOT NULL,
  "status" "NewsItemStatus" NOT NULL DEFAULT 'candidate',
  "priority" "NewsPriority" NOT NULL DEFAULT 'normal',
  "needsConfirmation" BOOLEAN NOT NULL DEFAULT false,
  "confirmationNotes" TEXT,
  "confirmedBy" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "moderationFlags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "rejectionReason" TEXT,
  "visibleFrom" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "approvedAt" TIMESTAMP(3),
  "approvedBy" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NewsItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NewsDelivery" (
  "id" TEXT NOT NULL,
  "newsItemId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "twilioSid" TEXT,
  "error" TEXT,
  "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NewsDelivery_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "NewsSource_type_handle_key" ON "NewsSource"("type", "handle");
CREATE INDEX IF NOT EXISTS "NewsSource_enabled_idx" ON "NewsSource"("enabled");
CREATE INDEX IF NOT EXISTS "NewsSource_defaultCategory_idx" ON "NewsSource"("defaultCategory");

CREATE UNIQUE INDEX IF NOT EXISTS "NewsItem_sourceId_sourceExternalId_key" ON "NewsItem"("sourceId", "sourceExternalId");
CREATE INDEX IF NOT EXISTS "NewsItem_status_category_visibleFrom_idx" ON "NewsItem"("status", "category", "visibleFrom");
CREATE INDEX IF NOT EXISTS "NewsItem_category_createdAt_idx" ON "NewsItem"("category", "createdAt");
CREATE INDEX IF NOT EXISTS "NewsItem_zipCode_idx" ON "NewsItem"("zipCode");
CREATE INDEX IF NOT EXISTS "NewsItem_expiresAt_idx" ON "NewsItem"("expiresAt");
CREATE INDEX IF NOT EXISTS "NewsItem_contentFingerprint_idx" ON "NewsItem"("contentFingerprint");

CREATE UNIQUE INDEX IF NOT EXISTS "NewsDelivery_newsItemId_userId_key" ON "NewsDelivery"("newsItemId", "userId");
CREATE INDEX IF NOT EXISTS "NewsDelivery_userId_idx" ON "NewsDelivery"("userId");
CREATE INDEX IF NOT EXISTS "NewsDelivery_status_idx" ON "NewsDelivery"("status");
CREATE INDEX IF NOT EXISTS "NewsDelivery_sentAt_idx" ON "NewsDelivery"("sentAt");

DO $$ BEGIN
  ALTER TABLE "NewsItem" ADD CONSTRAINT "NewsItem_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "NewsSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "NewsDelivery" ADD CONSTRAINT "NewsDelivery_newsItemId_fkey" FOREIGN KEY ("newsItemId") REFERENCES "NewsItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
