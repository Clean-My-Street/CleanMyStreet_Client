import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from "firebase/firestore";

import { getDownloadURL, ref } from "firebase/storage";
import { db, storage } from "./firebase";

export const NEWS_CATEGORIES = [
  "Most Popular",
  "Recent News",
  "Illegal Dumping",
  "Waste Management",
  "Recycling",
  "Pollution",
  "Community Cleanup",
  "Sites",
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export type NewsArticle = {
  id: string;
  title: string;
  category: NewsCategory;
  story: string;
  imageUrl: string | null;
  publishedAt: Date;
  sourceName: string | null;
  sourceUrl: string | null;
  type: string | null;
};

function normalizeCategory(value: unknown): NewsCategory {
  if (typeof value !== "string") {
    return "Recent News";
  }

  const category = value.trim().toLowerCase();

  const categoryMap: Record<string, NewsCategory> = {
    "most popular": "Most Popular",
    "recent news": "Recent News",
    "news": "Recent News",
    "illegal dumping": "Illegal Dumping",
    "dumping": "Illegal Dumping",
    "waste management": "Waste Management",
    "municipal waste": "Waste Management",
    "recycling": "Recycling",
    "pollution": "Pollution",
    "environmental pollution": "Pollution",
    "community cleanup": "Community Cleanup",
    "community clean-up": "Community Cleanup",
    "cleanup": "Community Cleanup",
    "sites": "Sites",
  };

  return categoryMap[category] ?? "Recent News";
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

function getFirestoreDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof value.toDate === "function"
  ) {
    const date = value.toDate();

    return date instanceof Date && !Number.isNaN(date.getTime())
      ? date
      : null;
  }

  // The admin collection stores publishDate as a YYYY-MM-DD string, while
  // older mobile records may store publishedAt as a Firestore Timestamp.
  if (typeof value === "string" && value.trim()) {
    const date = new Date(value.trim());
    return Number.isNaN(date.getTime()) ? null : date;
  }

  return null;
}

function firstNonEmptyString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

async function getArticleImageUrl(
  data: Record<string, unknown>,
  imageUrlCache: Map<string, Promise<string | null>>,
): Promise<string | null> {
  const imageUrl =
    typeof data.imageUrl === "string"
      ? data.imageUrl.trim()
      : "";

  if (imageUrl && isHttpUrl(imageUrl)) {
    return imageUrl;
  }

  const imagePath =
    typeof data.imagePath === "string" && data.imagePath.trim()
      ? data.imagePath.trim()
      : imageUrl;

  if (!imagePath) return null;

  if (isHttpUrl(imagePath)) return imagePath;

  const cachedUrl = imageUrlCache.get(imagePath);

  if (cachedUrl) return cachedUrl;

  const downloadUrl = getDownloadURL(
    ref(storage, imagePath),
  ).catch(() => {
    imageUrlCache.delete(imagePath);
    return null;
  });

  imageUrlCache.set(imagePath, downloadUrl);

  return downloadUrl;
}

export function subscribeNewsArticles(
  onArticles: (articles: NewsArticle[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {

  // Firestore rules are not filters. This status constraint is required so a
  // normal signed-in client query only asks for documents its rules allow.
  const articlesQuery = query(
    collection(db, "newsArticles"),
    where("status", "==", "Published"),
    limit(100),
  );

  let isActive = true;
  let snapshotVersion = 0;

  const imageUrlCache = new Map<string, Promise<string | null>>();

  const unsubscribe = onSnapshot(
    articlesQuery,

    (snapshot) => {
      const version = ++snapshotVersion;
      if (__DEV__) {
        console.info("[news] Published Firestore documents received", {
          count: snapshot.size,
          ids: snapshot.docs.map((article) => article.id),
        });
      }

      void Promise.all(
        snapshot.docs.map(async (article) => {
          const data = article.data();

          const story = firstNonEmptyString(
            data.summary,
            data.description,
            data.story,
          );
          const publishedAt = getFirestoreDate(
            data.publishDate ?? data.publishedAt ?? data.createdAt,
          );

          if (
            typeof data.title !== "string" ||
            !data.title.trim() ||
            !story ||
            !publishedAt
          ) {
            return null;
          }

          const sourceName = firstNonEmptyString(
            data.author,
            data.sourceName,
          );

          const candidateSourceUrl = firstNonEmptyString(
            data.sourceUrl,
            data.link,
          );
          const sourceUrl = candidateSourceUrl &&
              isHttpUrl(candidateSourceUrl)
            ? candidateSourceUrl
            : null;

          return {
            id: article.id,
            title: data.title.trim(),
            category: normalizeCategory(data.category),
            story,
            imageUrl: await getArticleImageUrl(
              data,
              imageUrlCache,
            ),
            publishedAt,
            sourceName,
            sourceUrl,
            type: firstNonEmptyString(data.type),
          } satisfies NewsArticle;
        }),
      )
        .then((results) => {
          if (!isActive || version !== snapshotVersion) return;

          const articles = results
            .filter(
              (article): article is NewsArticle => article !== null,
            )
            .sort(
              (first, second) =>
                second.publishedAt.getTime() - first.publishedAt.getTime(),
            );

          if (__DEV__) {
            console.info("[news] Normalized articles delivered to screens", {
              count: articles.length,
              articles,
              skippedDocuments: snapshot.size - articles.length,
            });
          }

          onArticles(articles);
        })
        .catch((error: unknown) => {
          if (!isActive || version !== snapshotVersion) return;

          if (__DEV__) {
            console.error("[news] Could not normalize published articles", error);
          }
          onError(
            error instanceof Error
              ? error
              : new Error("Could not load news articles."),
          );
        });
    },

    (error) => {
      if (isActive) {
        if (__DEV__) {
          console.error("[news] Firestore subscription failed", {
            code: error.code,
            message: error.message,
          });
        }
        onError(error);
      }
    },
  );

  return () => {
    isActive = false;
    unsubscribe();
    imageUrlCache.clear();
  };
}
