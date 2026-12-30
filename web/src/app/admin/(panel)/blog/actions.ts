"use server";

import { revalidatePath } from "next/cache";
import { backWith, field, requireCapabilityPage } from "@/lib/admin-guard";
import { blogPostSchema } from "@/lib/validation";
import { createBlogPost, deleteBlogPost, updateBlogPost, getBlogPostById } from "@/lib/services/cms";
import { recordAudit } from "@/lib/services/audit";

function readForm(formData: FormData) {
  return blogPostSchema.safeParse({
    slug: field(formData, "slug"),
    title: field(formData, "title"),
    excerpt: field(formData, "excerpt"),
    body: field(formData, "body"),
    coverImageUrl: field(formData, "coverImageUrl"),
    author: field(formData, "author"),
    category: field(formData, "category"),
    status: field(formData, "status") || "draft",
  });
}

function firstIssue(result: { success: false; error: { issues: { message: string }[] } }): string {
  return result.error.issues[0]?.message ?? "Check the fields and try again.";
}

export async function createBlogPostAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/blog");
  const parsed = readForm(formData);
  if (!parsed.success) backWith("/admin/blog", "error", firstIssue(parsed));
  try {
    const id = await createBlogPost({
      slug: parsed.data.slug,
      title: parsed.data.title,
      excerpt: parsed.data.excerpt || null,
      body: parsed.data.body,
      coverImageUrl: parsed.data.coverImageUrl || null,
      author: parsed.data.author || null,
      category: parsed.data.category || null,
      status: parsed.data.status,
    });
    await recordAudit({
      actor: { id: admin.id, email: admin.email },
      action: "blog.created",
      entityType: "blog_post",
      entityId: id,
      summary: `Created article "${parsed.data.title}" (${parsed.data.status})`,
    });
  } catch (error) {
    backWith("/admin/blog", "error", error instanceof Error ? error.message : "The article could not be saved.");
  }
  revalidatePath("/blog");
  revalidatePath(`/blog/${parsed.data.slug}`);
  revalidatePath("/admin/blog");
  backWith("/admin/blog", "notice", "Article added.");
}

export async function updateBlogPostAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/blog");
  const id = field(formData, "id");
  if (!id) backWith("/admin/blog", "error", "Choose an article.");
  const parsed = readForm(formData);
  if (!parsed.success) backWith("/admin/blog", "error", firstIssue(parsed));
  const before = await getBlogPostById(id);
  try {
    await updateBlogPost(id, {
      slug: parsed.data.slug,
      title: parsed.data.title,
      excerpt: parsed.data.excerpt || null,
      body: parsed.data.body,
      coverImageUrl: parsed.data.coverImageUrl || null,
      author: parsed.data.author || null,
      category: parsed.data.category || null,
      status: parsed.data.status,
    });
    await recordAudit({
      actor: { id: admin.id, email: admin.email },
      action: "blog.updated",
      entityType: "blog_post",
      entityId: id,
      summary: `Updated article "${parsed.data.title}" (${parsed.data.status})`,
    });
  } catch (error) {
    backWith("/admin/blog", "error", error instanceof Error ? error.message : "The article could not be saved.");
  }
  revalidatePath("/blog");
  if (before) revalidatePath(`/blog/${before.slug}`);
  revalidatePath(`/blog/${parsed.data.slug}`);
  revalidatePath("/admin/blog");
  backWith("/admin/blog", "notice", "Article saved.");
}

export async function deleteBlogPostAction(formData: FormData) {
  const admin = await requireCapabilityPage("cms", "write", "/admin/blog");
  const id = field(formData, "id");
  const before = await getBlogPostById(id);
  if (!before) backWith("/admin/blog", "error", "That article no longer exists.");
  await deleteBlogPost(id);
  await recordAudit({
    actor: { id: admin.id, email: admin.email },
    action: "blog.deleted",
    entityType: "blog_post",
    entityId: id,
    summary: `Deleted article "${before.title}"`,
  });
  revalidatePath("/blog");
  revalidatePath(`/blog/${before.slug}`);
  revalidatePath("/admin/blog");
  backWith("/admin/blog", "notice", "Article deleted.");
}
