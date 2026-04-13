-- =====================================================
-- 基金投资助手 - 数据库架构
-- =====================================================

CREATE TABLE IF NOT EXISTS funds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    type TEXT,
    company TEXT,
    manager TEXT,
    nav REAL,
    acc_nav REAL,
    nav_date TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fund_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    amount REAL NOT NULL,
    shares REAL,
    nav REAL NOT NULL,
    fee REAL DEFAULT 0,
    date TEXT NOT NULL,
    note TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (fund_id) REFERENCES funds(id)
);

CREATE TABLE IF NOT EXISTS positions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fund_id INTEGER NOT NULL UNIQUE,
    total_shares REAL NOT NULL DEFAULT 0,
    cost_amount REAL NOT NULL DEFAULT 0,
    current_value REAL,
    profit_loss REAL,
    profit_rate REAL,
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (fund_id) REFERENCES funds(id)
);

CREATE TABLE IF NOT EXISTS confirmed_nav_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fund_id INTEGER NOT NULL,
    nav REAL NOT NULL,
    acc_nav REAL,
    growth_rate REAL,
    date TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (fund_id) REFERENCES funds(id),
    UNIQUE(fund_id, date)
);

CREATE TABLE IF NOT EXISTS estimated_nav_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fund_id INTEGER NOT NULL,
    estimate_nav REAL NOT NULL,
    estimate_growth_rate REAL,
    estimate_time TEXT,
    date TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (fund_id) REFERENCES funds(id),
    UNIQUE(fund_id, date)
);

CREATE TABLE IF NOT EXISTS watchlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fund_id INTEGER NOT NULL UNIQUE,
    added_at TEXT DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (fund_id) REFERENCES funds(id)
);

CREATE TABLE IF NOT EXISTS portfolio_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL UNIQUE,
    total_assets REAL NOT NULL,
    total_cost REAL NOT NULL,
    total_profit_loss REAL NOT NULL,
    total_profit_rate REAL NOT NULL,
    today_profit REAL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS non_trading_days (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL UNIQUE,
    description TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- indexes
CREATE INDEX IF NOT EXISTS idx_transactions_fund_id ON transactions(fund_id);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);
CREATE INDEX IF NOT EXISTS idx_transactions_fund_id_date ON transactions(fund_id, date);
CREATE INDEX IF NOT EXISTS idx_confirmed_nav_fund_id ON confirmed_nav_history(fund_id);
CREATE INDEX IF NOT EXISTS idx_confirmed_nav_date ON confirmed_nav_history(date);
CREATE INDEX IF NOT EXISTS idx_confirmed_nav_fund_date ON confirmed_nav_history(fund_id, date);

CREATE INDEX IF NOT EXISTS idx_estimated_nav_fund_id ON estimated_nav_history(fund_id);
CREATE INDEX IF NOT EXISTS idx_estimated_nav_date ON estimated_nav_history(date);
CREATE INDEX IF NOT EXISTS idx_estimated_nav_fund_date ON estimated_nav_history(fund_id, date);
CREATE INDEX IF NOT EXISTS idx_positions_fund_id ON positions(fund_id);
CREATE INDEX IF NOT EXISTS idx_watchlist_fund_id ON watchlist(fund_id);
CREATE INDEX IF NOT EXISTS idx_portfolio_snapshots_date ON portfolio_snapshots(date);
CREATE INDEX IF NOT EXISTS idx_non_trading_days_date ON non_trading_days(date);

-- triggers
CREATE TRIGGER IF NOT EXISTS confirmed_nav_insert_trigger AFTER INSERT ON confirmed_nav_history BEGIN
    UPDATE confirmed_nav_history SET created_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime') WHERE id = new.id AND (created_at IS NULL OR updated_at IS NULL);
END;

CREATE TRIGGER IF NOT EXISTS confirmed_nav_update_trigger AFTER UPDATE ON confirmed_nav_history BEGIN
    UPDATE confirmed_nav_history SET updated_at = datetime('now', 'localtime') WHERE id = new.id;
END;

CREATE TRIGGER IF NOT EXISTS estimated_nav_insert_trigger AFTER INSERT ON estimated_nav_history BEGIN
    UPDATE estimated_nav_history SET created_at = datetime('now', 'localtime') WHERE id = new.id AND created_at IS NULL;
END;

CREATE TRIGGER IF NOT EXISTS transactions_insert_trigger AFTER INSERT ON transactions BEGIN
    UPDATE transactions SET created_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime') WHERE id = new.id AND (created_at IS NULL OR updated_at IS NULL);
END;

CREATE TRIGGER IF NOT EXISTS transactions_update_trigger AFTER UPDATE ON transactions BEGIN
    UPDATE transactions SET updated_at = datetime('now', 'localtime') WHERE id = new.id;
END;

CREATE TRIGGER IF NOT EXISTS portfolio_snapshots_insert_trigger AFTER INSERT ON portfolio_snapshots BEGIN
    UPDATE portfolio_snapshots SET created_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime') WHERE id = new.id AND (created_at IS NULL OR updated_at IS NULL);
END;

CREATE TRIGGER IF NOT EXISTS portfolio_snapshots_update_trigger AFTER UPDATE ON portfolio_snapshots BEGIN
    UPDATE portfolio_snapshots SET updated_at = datetime('now', 'localtime') WHERE id = new.id;
END;

-- app authentication
CREATE TABLE IF NOT EXISTS app_auth (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- default settings
INSERT OR IGNORE INTO settings (key, value) VALUES ('float_opacity', '1.0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('float_always_on_top', 'false');
INSERT OR IGNORE INTO settings (key, value) VALUES ('float_background_style', 'glass');
INSERT OR IGNORE INTO settings (key, value) VALUES ('position_shortcut', 'Alt+P');
INSERT OR IGNORE INTO settings (key, value) VALUES ('float_show_total_assets', 'true');
INSERT OR IGNORE INTO settings (key, value) VALUES ('float_show_total_profit', 'true');
INSERT OR IGNORE INTO settings (key, value) VALUES ('self_check_enabled', 'true');
INSERT OR IGNORE INTO settings (key, value) VALUES ('self_check_last_time', '');
INSERT OR IGNORE INTO settings (key, value) VALUES ('self_check_last_result', '');
INSERT OR IGNORE INTO settings (key, value) VALUES ('last_estimate_nav_date', '');
