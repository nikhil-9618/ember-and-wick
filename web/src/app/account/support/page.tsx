import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getStoreSettings } from "@/lib/services/content";
import { ContactForm } from "@/components/site/contact-form";

export const metadata: Metadata = { title: "Customer support", robots: { index: false, follow: false } };

export default async function AccountSupportPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account/support");

  const [settings, db] = [await getStoreSettings(), await getDb()];
  const messages = (await db.contact_messages
    .find({ email: user.email })
    .sort({ created_at: -1 })
    .limit(20)
    .toArray()) as any[];

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_0.9fr]">
      <section>
        <h2 className="text-xl">Customer support</h2>
        <p className="mt-1 mb-5 text-sm text-sand/70">
          Write to{" "}
          <a href={`mailto:${settings.supportEmail}`} className="text-[#d99055] hover:underline">
            {settings.supportEmail}
          </a>{" "}
          or call {settings.supportPhone}. We reply within one business day, Monday to Saturday.
        </p>
        <ContactForm defaultName={user.name} defaultEmail={user.email} />
      </section>

      <aside>
        <h2 className="text-xl">Your messages</h2>
        {messages.length === 0 ? (
          <p className="mt-3 text-sm text-sand/70">Nothing sent from this address yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-ivory/12 border-y border-ivory/12">
            {messages.map((message) => (
              <li key={message._id} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm">{message.subject ?? "No subject"}</p>
                  <span className="text-xs uppercase tracking-wider text-sand/70">{message.status}</span>
                </div>
                <p className="mt-1 line-clamp-3 text-xs text-sand/70">{message.message}</p>
                <p className="mt-1 text-xs text-sand/70">
                  {new Date(message.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-sand/70">
          A reply comes by email to this address. Check your spam folder if you don&apos;t see it within a day.
        </p>
      </aside>
    </div>
  );
}
