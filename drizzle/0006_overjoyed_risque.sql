CREATE TYPE "public"."content_page_status" AS ENUM('draft', 'published', 'disabled');--> statement-breakpoint
CREATE TABLE "content_pages" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "content_pages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"locale" "locale" DEFAULT 'ar' NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"draft_title" text,
	"draft_body" text,
	"status" "content_page_status" DEFAULT 'draft' NOT NULL,
	"is_legal" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content_pages" ADD CONSTRAINT "content_pages_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "content_pages_locale_slug_uq" ON "content_pages" USING btree ("locale","slug");--> statement-breakpoint
CREATE INDEX "content_pages_updated_by_idx" ON "content_pages" USING btree ("updated_by");