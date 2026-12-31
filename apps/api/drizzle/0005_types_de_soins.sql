CREATE TABLE "treatment_forms" (
	"treatment_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	CONSTRAINT "treatment_forms_treatment_id_template_id_pk" PRIMARY KEY("treatment_id","template_id")
);
--> statement-breakpoint
CREATE TABLE "treatments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name_fr" text NOT NULL,
	"name_en" text NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "treatment_id" uuid;--> statement-breakpoint
ALTER TABLE "treatment_notes" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "treatment_forms" ADD CONSTRAINT "treatment_forms_treatment_id_treatments_id_fk" FOREIGN KEY ("treatment_id") REFERENCES "public"."treatments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_forms" ADD CONSTRAINT "treatment_forms_template_id_form_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."form_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_treatment_id_treatments_id_fk" FOREIGN KEY ("treatment_id") REFERENCES "public"."treatments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Les types de soins de l'ancienne app. Le super admin y associe ses formulaires.
INSERT INTO "treatments" ("name_fr", "name_en") VALUES
	('Électrolyse', 'Electrolysis'),
	('Épilation à la cire', 'Waxing'),
	('Épilation au sucre', 'Sugaring'),
	('Extensions de cils', 'Eyelash extensions'),
	('Massage', 'Massage'),
	('Peeling', 'Peel'),
	('Pose d’ongles', 'Nail application'),
	('Rehaussement de cils', 'Lash lift'),
	('Soin du visage', 'Facial'),
	('Pédicure', 'Pedicure'),
	('Thermocoagulation', 'Thermocoagulation'),
	('Microneedling', 'Microneedling'),
	('Maquillage permanent', 'Permanent makeup'),
	('Maquillage', 'Makeup'),
	('Lumière pulsée (IPL)', 'Intense pulsed light (IPL)'),
	('Microdermabrasion', 'Microdermabrasion'),
	('Coiffure', 'Hairdressing'),
	('Bronzage', 'Tanning'),
	('Manucure', 'Manicure');
