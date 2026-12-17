-- Step 07: Multi-tenancy schema
-- Tenants table (companies) with tier for shared vs dedicated database
-- Company settings cached in Workers KV (org:<orgId>:settings)
-- All business tables have org_id and row-level security (RLS)
-- Auth data (users, sessions, oauth) is managed by Better Auth via D1

-- Tenants table
CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    tier TEXT NOT NULL DEFAULT 'shared',
    dedicated_database_url TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

-- Company settings table (cached in Workers KV under org:<orgId>:settings)
CREATE TABLE IF NOT EXISTS company_settings (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL UNIQUE,
    currency TEXT NOT NULL DEFAULT 'USD',
    fiscal_year_start TEXT NOT NULL DEFAULT '2026-01-01',
    sales_threshold INTEGER NOT NULL DEFAULT 10000,
    updated_at INTEGER NOT NULL
);

-- Notes table (kept from step 05 with RLS)
CREATE TABLE IF NOT EXISTS note (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- Organizations table
CREATE TABLE IF NOT EXISTS organization (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT UNIQUE,
    created_at INTEGER NOT NULL
);

-- Members table
CREATE TABLE IF NOT EXISTS member (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- Business tables for sales
CREATE TABLE IF NOT EXISTS product (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    price_cents INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS product_category (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS product_tag (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- Many-to-many: products <-> tags
CREATE TABLE IF NOT EXISTS product_tag_relation (
    product_id TEXT NOT NULL,
    tag_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (product_id, tag_id)
);

CREATE TABLE IF NOT EXISTS customer (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    address TEXT,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "order" (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    customer_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    total_cents INTEGER NOT NULL DEFAULT 0,
    payment_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_item (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    price_cents INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);

-- Row-level security policies
-- Enable FORCE ROW LEVEL SECURITY on all business tables
-- USING: hides other companies' rows from reads
-- WITH CHECK: refuses writing a row for another company

-- Tenants policies
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenants_org_policy ON tenants;
CREATE POLICY tenants_org_policy ON tenants
    USING (org_id = current_setting('app.tenant_id', true))
    WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Company settings policies
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_settings_org_policy ON company_settings;
CREATE POLICY company_settings_org_policy ON company_settings
    USING (org_id = current_setting('app.tenant_id', true))
    WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Notes policies
ALTER TABLE note ENABLE ROW LEVEL SECURITY;
ALTER TABLE note FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS note_org_policy ON note;
CREATE POLICY note_org_policy ON note
    USING (org_id = current_setting('app.tenant_id', true))
    WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Organization policies
ALTER TABLE organization ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_org_policy ON organization;
CREATE POLICY org_org_policy ON organization
    USING (id = current_setting('app.tenant_id', true));

-- Member policies
ALTER TABLE member ENABLE ROW LEVEL SECURITY;
ALTER TABLE member FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS member_org_policy ON member;
CREATE POLICY member_org_policy ON member
    USING (organization_id = current_setting('app.tenant_id', true))
    WITH CHECK (organization_id = current_setting('app.tenant_id', true));

-- Product policies
ALTER TABLE product ENABLE ROW LEVEL SECURITY;
ALTER TABLE product FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_org_policy ON product;
CREATE POLICY product_org_policy ON product
    USING (org_id = current_setting('app.tenant_id', true))
    WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Product category policies
ALTER TABLE product_category ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_category FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_category_org_policy ON product_category;
CREATE POLICY product_category_org_policy ON product_category
    USING (org_id = current_setting('app.tenant_id', true))
    WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Product tag policies
ALTER TABLE product_tag ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_tag FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_tag_org_policy ON product_tag;
CREATE POLICY product_tag_org_policy ON product_tag
    USING (org_id = current_setting('app.tenant_id', true))
    WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Product tag relation policies
ALTER TABLE product_tag_relation ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_tag_relation FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_tag_relation_org_policy ON product_tag_relation;
CREATE POLICY product_tag_relation_org_policy ON product_tag_relation
    USING (product_id IN (SELECT id FROM product WHERE org_id = current_setting('app.tenant_id', true)))
    WITH CHECK (product_id IN (SELECT id FROM product WHERE org_id = current_setting('app.tenant_id', true)));

-- Customer policies
ALTER TABLE customer ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS customer_org_policy ON customer;
CREATE POLICY customer_org_policy ON customer
    USING (org_id = current_setting('app.tenant_id', true))
    WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Order policies
ALTER TABLE "order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_org_policy ON "order";
CREATE POLICY order_org_policy ON "order"
    USING (org_id = current_setting('app.tenant_id', true))
    WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Order item policies
ALTER TABLE order_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_item_org_policy ON order_item;
CREATE POLICY order_item_org_policy ON order_item
    USING (order_id IN (SELECT id FROM "order" WHERE org_id = current_setting('app.tenant_id', true)))
    WITH CHECK (order_id IN (SELECT id FROM "order" WHERE org_id = current_setting('app.tenant_id', true)));

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS note_org_user_idx ON note (org_id, user_id);
CREATE INDEX IF NOT EXISTS note_org_idx ON note (org_id);
CREATE INDEX IF NOT EXISTS member_org_idx ON member (organization_id);
CREATE INDEX IF NOT EXISTS member_user_idx ON member (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS member_org_user_uidx ON member (organization_id, user_id);
CREATE INDEX IF NOT EXISTS organization_slug_idx ON organization (slug);
CREATE INDEX IF NOT EXISTS tenants_org_idx ON tenants (org_id);
CREATE INDEX IF NOT EXISTS company_settings_org_idx ON company_settings (org_id);
CREATE INDEX IF NOT EXISTS product_org_idx ON product (org_id);
CREATE INDEX IF NOT EXISTS product_category_org_idx ON product_category (org_id);
CREATE INDEX IF NOT EXISTS product_tag_org_idx ON product_tag (org_id);
CREATE INDEX IF NOT EXISTS product_tag_relation_product_idx ON product_tag_relation (product_id);
CREATE INDEX IF NOT EXISTS product_tag_relation_tag_idx ON product_tag_relation (tag_id);
CREATE INDEX IF NOT EXISTS customer_org_idx ON customer (org_id);
CREATE INDEX IF NOT EXISTS order_org_idx ON "order" (org_id);
CREATE INDEX IF NOT EXISTS order_customer_idx ON "order" (customer_id);
CREATE INDEX IF NOT EXISTS order_item_order_idx ON order_item (order_id);
CREATE INDEX IF NOT EXISTS order_item_product_idx ON order_item (product_id);
