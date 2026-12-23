CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, cat TEXT NOT NULL, image TEXT NOT NULL, description TEXT NOT NULL,
  price INTEGER NOT NULL CHECK(price>=0), variants TEXT NOT NULL, custom INTEGER NOT NULL DEFAULT 0,
  sample INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1, warehouse INTEGER NOT NULL DEFAULT 0 CHECK(warehouse>=0),
  showroom INTEGER NOT NULL DEFAULT 0 CHECK(showroom>=0), gst_rate REAL NOT NULL DEFAULT 0 CHECK(gst_rate>=0 AND gst_rate<=100),
  hsn TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', pin TEXT NOT NULL DEFAULT '',
  gstin TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS coupons (code TEXT PRIMARY KEY, percent REAL NOT NULL CHECK(percent>0 AND percent<=100), active INTEGER NOT NULL DEFAULT 1, expires TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS delivery (pin TEXT PRIMARY KEY, city TEXT NOT NULL, state TEXT NOT NULL, fee INTEGER NOT NULL CHECK(fee>=0), days INTEGER NOT NULL CHECK(days>0), cod INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), details TEXT NOT NULL,
  lines TEXT NOT NULL, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, tax INTEGER NOT NULL, shipping INTEGER NOT NULL, total INTEGER NOT NULL,
  coupon TEXT NOT NULL DEFAULT '', sample INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'Requested', payment TEXT NOT NULL DEFAULT 'Unpaid',
  method TEXT NOT NULL DEFAULT 'Quotation', gateway_order TEXT NOT NULL DEFAULT '', gateway_payment TEXT NOT NULL DEFAULT '',
  courier TEXT NOT NULL DEFAULT '', tracking TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id,created_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS order_stock_guard BEFORE UPDATE OF status ON orders
WHEN OLD.status='Requested' AND NEW.status='Confirmed' AND NEW.sample=0
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM (SELECT json_extract(value,'$.id') AS pid,SUM(json_extract(value,'$.qty')) AS need FROM json_each(NEW.lines) GROUP BY pid) x
    LEFT JOIN products p ON p.id=x.pid WHERE p.id IS NULL OR p.active<>1 OR p.sample<>0 OR p.warehouse<x.need
  ) THEN RAISE(ABORT,'Insufficient verified warehouse stock') END;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS order_stock_reserve AFTER UPDATE OF status ON orders
WHEN OLD.status='Requested' AND NEW.status='Confirmed' AND NEW.sample=0
BEGIN
  UPDATE products SET warehouse=warehouse-(SELECT SUM(json_extract(value,'$.qty')) FROM json_each(NEW.lines) WHERE json_extract(value,'$.id')=products.id)
  WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(NEW.lines));
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS order_stock_restore AFTER UPDATE OF status ON orders
WHEN OLD.status='Confirmed' AND NEW.status='Cancelled' AND NEW.sample=0
BEGIN
  UPDATE products SET warehouse=warehouse+(SELECT SUM(json_extract(value,'$.qty')) FROM json_each(NEW.lines) WHERE json_extract(value,'$.id')=products.id)
  WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(NEW.lines));
END;
