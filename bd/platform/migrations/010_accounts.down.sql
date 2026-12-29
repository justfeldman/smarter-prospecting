DROP INDEX activities_by_user;
DELETE FROM sender_profiles s WHERE EXISTS (SELECT 1 FROM sender_profiles t
    WHERE t.organization_id = s.organization_id
      AND (t.created_at, t.user_id) < (s.created_at, s.user_id));
ALTER TABLE sender_profiles DROP CONSTRAINT sender_profiles_pkey;
ALTER TABLE sender_profiles DROP COLUMN user_id;
ALTER TABLE sender_profiles ADD PRIMARY KEY (organization_id);
ALTER TABLE organizations DROP COLUMN outlook_client_id;
DROP TABLE invitations;
DROP TABLE sign_ins;
ALTER TABLE users DROP COLUMN password_hash;
