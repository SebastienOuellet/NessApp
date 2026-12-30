ALTER TABLE "appointments" ADD COLUMN "reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "centers" ADD COLUMN "trial_ends_at" timestamp with time zone DEFAULT now() + interval '7 days' NOT NULL;--> statement-breakpoint
ALTER TABLE "centers" ADD COLUMN "stripe_customer_id" text;--> statement-breakpoint
ALTER TABLE "centers" ADD COLUMN "plan" text;--> statement-breakpoint
ALTER TABLE "centers" ADD COLUMN "subscription_status" text;--> statement-breakpoint
ALTER TABLE "centers" ADD COLUMN "subscription_renews_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "centers" ADD COLUMN "subscription_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "centers" ADD CONSTRAINT "centers_stripe_customer_id_unique" UNIQUE("stripe_customer_id");