-- Accounts are optional. Without one, the app has a single user and answers only on its own computer.
ALTER TABLE users ADD COLUMN password_hash text;

-- Only a fingerprint of each secret is kept, so a copy of the database signs nobody in.
CREATE TABLE sign_ins (
    token_hash       text PRIMARY KEY,
    organization_id  uuid NOT NULL,
    user_id          uuid NOT NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    last_seen_at     timestamptz NOT NULL DEFAULT now(),
    expires_at       timestamptz NOT NULL,
    FOREIGN KEY (organization_id, user_id) REFERENCES organization_members ON DELETE CASCADE
);
CREATE INDEX sign_ins_by_user ON sign_ins (user_id);

-- A link that lets one person make an account, or choose a new password.
CREATE TABLE invitations (
    token_hash       text PRIMARY KEY,
    organization_id  uuid NOT NULL REFERENCES organizations,
    -- Set when it is for somebody who is a member already.
    user_id          uuid REFERENCES users,
    name             text NOT NULL,
    role             text NOT NULL CHECK (role IN ('owner', 'member')),
    created_at       timestamptz NOT NULL DEFAULT now(),
    expires_at       timestamptz NOT NULL,
    used_at          timestamptz
);

-- Microsoft's id for this app, which everybody in the organization shares. It is not a secret.
ALTER TABLE organizations ADD COLUMN outlook_client_id text;

-- Everybody writes under their own name.
ALTER TABLE sender_profiles ADD COLUMN user_id uuid REFERENCES users;
UPDATE sender_profiles s SET user_id = (SELECT m.user_id FROM organization_members m
    WHERE m.organization_id = s.organization_id
    ORDER BY m.role = 'owner' DESC, m.created_at, m.user_id LIMIT 1);
DELETE FROM sender_profiles WHERE user_id IS NULL;
ALTER TABLE sender_profiles ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE sender_profiles DROP CONSTRAINT sender_profiles_pkey;
ALTER TABLE sender_profiles ADD PRIMARY KEY (organization_id, user_id);

CREATE INDEX activities_by_user ON activities (organization_id, user_id, occurred_at DESC);
