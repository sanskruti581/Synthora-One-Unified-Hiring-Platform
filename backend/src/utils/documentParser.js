import { createRequire } from "module";
import mammoth from "mammoth";

const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse/lib/pdf-parse.js");

/**
 * Extracts plain text from an uploaded PDF, DOCX, or TXT buffer.
 * Fails gracefully with an empty string so uploads never block drive or profile saving.
 */
export async function extractDocumentText(buffer, filename = "", mimeType = "") {
  if (!buffer || !Buffer.isBuffer(buffer)) return "";

  const lowerName = String(filename || "").toLowerCase();
  const lowerMime = String(mimeType || "").toLowerCase();

  try {
    if (lowerName.endsWith(".pdf") || lowerMime.includes("pdf")) {
      const result = await pdfParse(buffer);
      return cleanExtractedText(result?.text || "");
    }

    if (lowerName.endsWith(".docx") || lowerMime.includes("wordprocessingml")) {
      const result = await mammoth.extractRawText({ buffer });
      return cleanExtractedText(result?.value || "");
    }

    if (lowerName.endsWith(".txt") || lowerName.endsWith(".md") || lowerMime.startsWith("text/")) {
      return cleanExtractedText(buffer.toString("utf8"));
    }
  } catch (err) {
    console.warn(`[documentParser] Could not extract text from '${filename}':`, err?.message || err);
  }

  return "";
}

function cleanExtractedText(text) {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 12000);
}

/**
 * Extracts a GitHub username from a full URL or raw username string.
 */
export function parseGithubUsername(input) {
  if (!input) return "";
  const trimmed = String(input).trim();
  if (!trimmed) return "";

  const urlMatch = trimmed.match(/github\.com\/([A-Za-z0-9-]+)/i);
  if (urlMatch?.[1]) return urlMatch[1];

  if (/^[A-Za-z0-9-]+$/.test(trimmed)) {
    return trimmed;
  }

  return "";
}

/**
 * Fetches public GitHub repositories for a student profile if a GitHub URL/username is provided.
 * Uses a short timeout and returns [] gracefully if offline or rate-limited.
 */
export async function fetchGithubRepositories(githubUrlOrUsername) {
  const username = parseGithubUsername(githubUrlOrUsername);
  if (!username) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const response = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=6`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "SynthoraOne-Hiring-Platform",
        },
        signal: controller.signal,
      }
    );

    if (!response.ok) return [];
    const repos = await response.json();
    if (!Array.isArray(repos)) return [];

    return repos
      .filter((repo) => !repo.fork)
      .slice(0, 5)
      .map((repo) => ({
        name: repo.name || "",
        description: repo.description || "",
        language: repo.language || "",
        url: repo.html_url || "",
        stars: Number(repo.stargazers_count || 0),
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

