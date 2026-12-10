CREATE TYPE "public"."battle_status" AS ENUM('SETUP', 'ACTIVE', 'ENDED');--> statement-breakpoint
CREATE TYPE "public"."participant_side" AS ENUM('A', 'B');--> statement-breakpoint
CREATE TYPE "public"."participant_status" AS ENUM('ACTIVE', 'ESCAPED', 'DEFEATED', 'DEAD');--> statement-breakpoint
CREATE TYPE "public"."turn_action_status" AS ENUM('PENDING', 'POSTED');--> statement-breakpoint
CREATE TABLE "battle_participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"battle_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"character_id" text NOT NULL,
	"display_name" text NOT NULL,
	"side" "participant_side" NOT NULL,
	"hp" integer NOT NULL,
	"max_hp" integer NOT NULL,
	"stat_modifiers" jsonb DEFAULT '{"atk":0,"def":0,"spAtk":0,"spDef":0,"spd":0}'::jsonb NOT NULL,
	"conditions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"recent_damages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"initiative" integer,
	"status" "participant_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "battle_participants_user_char_unique" UNIQUE("battle_id","user_id","character_id")
);
--> statement-breakpoint
CREATE TABLE "battle_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"battle_id" uuid NOT NULL,
	"round_number" integer NOT NULL,
	"active_effect" jsonb DEFAULT '{"weather":null,"terrain":null}'::jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "battle_rounds_battle_round_unique" UNIQUE("battle_id","round_number")
);
--> statement-breakpoint
CREATE TABLE "battles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guild_id" text,
	"channel_id" text NOT NULL,
	"starter_message_id" text NOT NULL,
	"sides" jsonb NOT NULL,
	"round" integer DEFAULT 0 NOT NULL,
	"status" "battle_status" DEFAULT 'SETUP' NOT NULL,
	"active_effect" jsonb DEFAULT '{"weather":null,"terrain":null}'::jsonb NOT NULL,
	"current_participant_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "battles_channel_starter_unique" UNIQUE("channel_id","starter_message_id")
);
--> statement-breakpoint
CREATE TABLE "turn_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"battle_id" uuid NOT NULL,
	"round_number" integer NOT NULL,
	"participant_id" uuid NOT NULL,
	"status" "turn_action_status" DEFAULT 'PENDING' NOT NULL,
	"move_id" text,
	"hit_roll" integer,
	"damage_roll" integer,
	"cc_rolls" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"posted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "battle_participants" ADD CONSTRAINT "battle_participants_battle_id_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "public"."battles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battle_rounds" ADD CONSTRAINT "battle_rounds_battle_id_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "public"."battles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turn_actions" ADD CONSTRAINT "turn_actions_battle_id_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "public"."battles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turn_actions" ADD CONSTRAINT "turn_actions_participant_id_battle_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."battle_participants"("id") ON DELETE cascade ON UPDATE no action;