// The app uses the same dark, minimal palette as the website:
// near-black grounds, warm ivory text, clay and sage accents.
export const colors = {
  /** Page background. */
  ivory: "#0f0c0a",
  /** Raised surface, for image wells and placeholders. */
  sand: "#1b1613",
  sandDeep: "#2a221d",
  /** Body text and the fill of primary buttons. */
  ink: "#f4efe6",
  /** Secondary text. */
  inkSoft: "#b7aa9b",
  clay: "#d99055",
  clayDark: "#e8b48f",
  sage: "#a8b99b",
  line: "#332a24",
  danger: "#f09072",
  /** Text field background. */
  white: "#171310",
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

export const radius = { sm: 2, md: 4, lg: 8 };

export const type = {
  display: { fontSize: 30, lineHeight: 34, color: colors.ink },
  title: { fontSize: 22, lineHeight: 27, color: colors.ink },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  small: { fontSize: 13, lineHeight: 18, color: colors.inkSoft },
  eyebrow: { fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase" as const, color: colors.inkSoft },
};
