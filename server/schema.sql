PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  min_days INTEGER NOT NULL CHECK (min_days >= 1),
  max_days INTEGER NOT NULL CHECK (max_days >= min_days),
  -- Participant créateur du groupe. Pas de clé étrangère ici pour éviter un
  -- cycle groups <-> participants ; le serveur maintient cette référence
  -- (création, transfert quand le créateur quitte, backfill des anciens
  -- groupes vers le participant le plus ancien).
  creator_participant_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_participants_group_id
  ON participants(group_id);

CREATE TABLE IF NOT EXISTS availability (
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('sure', 'probable', 'maybe', 'unlikely', 'impossible')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (participant_id, date)
);

CREATE INDEX IF NOT EXISTS idx_availability_date
  ON availability(date);

-- Une ligne par appareil et par groupe : une personne peut donc appartenir
-- à plusieurs groupes, et un participant peut être reconnu depuis plusieurs
-- appareils si nécessaire. Le jeton brut n'est jamais stocké, seulement son
-- hash SHA-256. L'adresse IP est interne, jamais renvoyée par l'API et ne
-- sert jamais seule d'autorisation.
CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  device_token_hash TEXT NOT NULL,
  ip_address TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  last_action TEXT NOT NULL,
  UNIQUE (group_id, device_token_hash)
);

CREATE INDEX IF NOT EXISTS idx_memberships_device_token_hash
  ON memberships(device_token_hash);

CREATE INDEX IF NOT EXISTS idx_memberships_participant_id
  ON memberships(participant_id);

-- Dashboard privé de l'éditeur. Une seule ligne d'authentification admin,
-- uniquement un hash scrypt salé du mot de passe choisi par Lucas.
CREATE TABLE IF NOT EXISTS admin_auth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  password_hash TEXT NOT NULL,
  session_secret TEXT NOT NULL,
  setup_completed_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Sessions admin côté serveur : seuls les hash du jeton de session et du
-- jeton CSRF sont stockés, jamais les valeurs brutes.
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  csrf_token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at
  ON admin_sessions(expires_at);

-- Journal minimal des actions admin : aucune donnée de groupe, aucun code,
-- aucun prénom, aucun mot de passe.
CREATE TABLE IF NOT EXISTS admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL
);
