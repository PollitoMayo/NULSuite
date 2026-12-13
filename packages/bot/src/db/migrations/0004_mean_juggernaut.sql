CREATE TABLE "economy_reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "economy_command_kind" NOT NULL,
	"discord_id" text NOT NULL,
	"guild_id" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "economy_reminders_user_kind_unique" UNIQUE("user_id","kind")
);
--> statement-breakpoint
ALTER TABLE "economy_reminders" ADD CONSTRAINT "economy_reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;