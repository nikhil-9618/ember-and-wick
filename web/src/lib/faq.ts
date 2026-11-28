/**
 * The FAQ copy that ships with the store. The admin panel stores its own
 * questions in MongoDB; these are shown only while that collection is empty, so a
 * fresh deployment still has helpful answers.
 */
export interface DefaultFaq {
  q: string;
  a: string;
}

export const DEFAULT_FAQS: DefaultFaq[] = [
  {
    q: "How do I get the best burn from a wooden wick?",
    a: "Trim the wick to 3-4 mm before every burn and pinch off the charred tip. Light it and let the flame establish for 20-30 seconds. Burn for 2-3 hours at a time so the melt pool reaches the edge of the vessel — this prevents tunnelling.",
  },
  {
    q: "Why does my candle smell stronger on the second burn?",
    a: "Our candles cure for seven days, but the first burn mostly evaporates the top layer of oil. From the second burn onward the scent throw settles and becomes more consistent.",
  },
  {
    q: "Is the wax really 100% natural?",
    a: "Our Signature line is a blend of Indian beeswax and natural soy wax. The Pure Beeswax line is 100% beeswax. We never use paraffin, palm wax or synthetic fragrance oils.",
  },
  {
    q: "When will my order ship?",
    a: "Orders are dispatched from Bengaluru in 1-2 business days. Delivery usually takes 3-6 business days depending on your PIN code. You will receive a tracking number by notification once it ships.",
  },
  {
    q: "Can I return a candle?",
    a: "Unlit candles in their original packaging can be returned within 7 days of delivery. Because of hygiene and safety rules we can't accept candles that have been burned. Damaged-on-arrival orders are replaced free — send us a photo within 48 hours.",
  },
  {
    q: "What payment methods do you accept?",
    a: "UPI, all major credit and debit cards, netbanking and wallets through Razorpay. We never store your card details; payment is completed on Razorpay's secure page.",
  },
  {
    q: "Do you offer gift wrapping?",
    a: "Every order ships in recycled kraft with a hand-stamped card. Add a gift note at checkout and we'll write it for you at no charge.",
  },
  {
    q: "My tracking hasn't updated. What should I do?",
    a: "Courier scans can lag by 24 hours, especially on Sundays. If there is no movement for 3 business days, write to us with your order number and we'll chase it with the courier.",
  },
];
