CREATE TYPE "public"."economy_command_kind" AS ENUM('WORK', 'CRIME');--> statement-breakpoint
CREATE TYPE "public"."economy_outcome" AS ENUM('SUCCESS', 'FAIL');--> statement-breakpoint
CREATE TABLE "economy_command_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guild_id" text NOT NULL,
	"kind" "economy_command_kind" NOT NULL,
	"outcome" "economy_outcome" DEFAULT 'SUCCESS' NOT NULL,
	"text" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "economy_commands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guild_id" text NOT NULL,
	"kind" "economy_command_kind" NOT NULL,
	"cooldown_seconds" integer DEFAULT 3600 NOT NULL,
	"min_payout" integer DEFAULT 50 NOT NULL,
	"max_payout" integer DEFAULT 200 NOT NULL,
	"success_rate" integer DEFAULT 100 NOT NULL,
	"min_fine" integer DEFAULT 0 NOT NULL,
	"max_fine" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "economy_commands_guild_kind_unique" UNIQUE("guild_id","kind")
);
--> statement-breakpoint
CREATE TABLE "economy_cooldowns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "economy_command_kind" NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "economy_cooldowns_user_kind_unique" UNIQUE("user_id","kind")
);
--> statement-breakpoint
CREATE TABLE "inventory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "inventory_user_item_unique" UNIQUE("user_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guild_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"emoji" text DEFAULT '' NOT NULL,
	"price" integer DEFAULT 0 NOT NULL,
	"stock" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "items_guild_name_unique" UNIQUE("guild_id","name")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guild_id" text NOT NULL,
	"discord_id" text NOT NULL,
	"username" text NOT NULL,
	"money" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_guild_discord_unique" UNIQUE("guild_id","discord_id")
);
--> statement-breakpoint
ALTER TABLE "economy_cooldowns" ADD CONSTRAINT "economy_cooldowns_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;