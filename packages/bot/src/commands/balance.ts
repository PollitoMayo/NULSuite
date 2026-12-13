import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandSubcommandBuilder,
} from "discord.js";
import { Command } from "../types/Command.js";
import {
  getOrCreateUser,
  getCooldownDueAt,
} from "../services/economy.js";

export const command: Command = {
  data: new SlashCommandSubcommandBuilder()
    .setName("balance")
    .setDescription("Muestra el dinero obtenido")
    .addUserOption((opt) =>
      opt.setName("usuario")
         .setDescription("Usuario a consultar (por defecto, tú)"),
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({ content: "Este comando solo funciona en un servidor.", flags: MessageFlags.Ephemeral });
      return;
    }

    const target = interaction.options.getUser("usuario") ?? interaction.user;
    if (target.bot) {
      await interaction.reply({ content: "Los bots no tienen economía.", flags: MessageFlags.Ephemeral });
      return;
    }

    const user = await getOrCreateUser(interaction.guildId, target.id, target.username);

    const [workDueAt, crimeDueAt] = await Promise.all([
      getCooldownDueAt(user.id, "WORK",  interaction.guildId),
      getCooldownDueAt(user.id, "CRIME", interaction.guildId),
    ]);

    const workStatus  = workDueAt  ? `listo <t:${Math.floor(workDueAt  / 1000)}:R>` : "disponible";
    const crimeStatus = crimeDueAt ? `listo <t:${Math.floor(crimeDueAt / 1000)}:R>` : "disponible";

    const isSelf = target.id === interaction.user.id;
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setAuthor({ name: target.username, iconURL: target.displayAvatarURL() })
      .setTitle(isSelf ? "💰 Tu balance" : `💰 Balance de ${target.username}`)
      .setDescription(`**${user.money}** 🪙`)
      .addFields(
        { name: "/nul work",  value: workStatus,  inline: true },
        { name: "/nul crime", value: crimeStatus, inline: true },
      );

    await interaction.reply({ embeds: [embed] });
  },
};
