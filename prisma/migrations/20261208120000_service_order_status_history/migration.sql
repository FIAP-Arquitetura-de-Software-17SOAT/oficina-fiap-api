-- Persistence audit: no new domain transitions or inferred historical timestamps.
BEGIN;
-- Prevent writes between baseline capture and trigger installation during rollout.
LOCK TABLE "service_order" IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE "service_order_status_history" (
  "id" BIGSERIAL PRIMARY KEY,
  "serviceOrderId" UUID NOT NULL REFERENCES "service_order"("id") ON DELETE CASCADE,
  "status" "ServiceOrderStatus" NOT NULL,
  "enteredAt" TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  "exitedAt" TIMESTAMPTZ
);
CREATE UNIQUE INDEX "service_order_status_history_open_key"
  ON "service_order_status_history"("serviceOrderId") WHERE "exitedAt" IS NULL;
CREATE INDEX "service_order_status_history_status_idx"
  ON "service_order_status_history"("status", "enteredAt");

CREATE FUNCTION record_service_order_status() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE transition_time TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  UPDATE service_order_status_history SET "exitedAt" = transition_time
    WHERE "serviceOrderId" = NEW.id AND "exitedAt" IS NULL;
  INSERT INTO service_order_status_history ("serviceOrderId", status, "enteredAt")
    VALUES (NEW.id, NEW.status, transition_time);
  RETURN NEW;
END;
$$;
CREATE TRIGGER service_order_status_audit AFTER INSERT OR UPDATE OF status ON service_order
  FOR EACH ROW EXECUTE FUNCTION record_service_order_status();
-- Existing orders start being observed now; do not invent their prior history.
INSERT INTO service_order_status_history ("serviceOrderId", status) SELECT id, status FROM service_order;
COMMIT;
