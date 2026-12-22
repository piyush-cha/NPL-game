CREATE TABLE "coin_transactions" (
	"id" text PRIMARY KEY NOT NULL,
	"pilot_id" text NOT NULL,
	"match_id" text,
	"amount" integer NOT NULL,
	"balance_after" integer DEFAULT 0 NOT NULL,
	"reason" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"lat" text NOT NULL,
	"lng" text NOT NULL,
	"env_type" text NOT NULL,
	"landmark" text DEFAULT 'neighbourhood' NOT NULL,
	"landmark_label" text DEFAULT '' NOT NULL,
	"metro" text DEFAULT '' NOT NULL,
	"zone" text DEFAULT 'Nagpur' NOT NULL,
	"seed" integer DEFAULT 0 NOT NULL,
	"playable" boolean DEFAULT true NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "match_results" ADD COLUMN "coins_awarded" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "location_id" text DEFAULT 'manewada-chowk' NOT NULL;--> statement-breakpoint
ALTER TABLE "pilots" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pilots" ADD COLUMN "coins" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pilots" ADD COLUMN "match_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "coin_transactions" ADD CONSTRAINT "coin_transactions_pilot_id_pilots_id_fk" FOREIGN KEY ("pilot_id") REFERENCES "public"."pilots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "coin_tx_pilot_match_reason_idx" ON "coin_transactions" USING btree ("pilot_id","match_id","reason");--> statement-breakpoint
CREATE INDEX "coin_tx_pilot_idx" ON "coin_transactions" USING btree ("pilot_id","created_at");--> statement-breakpoint
CREATE INDEX "locations_env_idx" ON "locations" USING btree ("env_type");