-- Create the bidora_app LOGIN role with a strong password first.
BEGIN;
GRANT CONNECT ON DATABASE postgres TO bidora_app;
GRANT USAGE ON SCHEMA bidora TO bidora_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA bidora TO bidora_app;
GRANT DELETE ON TABLE bidora."SupplierCredential" TO bidora_app;

CREATE POLICY bidora_app_access ON bidora."RFQ"
    TO bidora_app USING (true) WITH CHECK (true);
CREATE POLICY bidora_app_access ON bidora."Bid"
    TO bidora_app USING (true) WITH CHECK (true);
CREATE POLICY bidora_app_access ON bidora."SupplierCredential"
    TO bidora_app USING (true) WITH CHECK (true);
CREATE POLICY bidora_app_access ON bidora."AuditEvent"
    TO bidora_app USING (true) WITH CHECK (true);
CREATE POLICY bidora_app_access ON bidora."HostedWalletCheckpoint"
    TO bidora_app USING (true) WITH CHECK (true);
COMMIT;
