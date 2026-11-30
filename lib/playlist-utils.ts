export function generateM3uContent(mediaFiles: string): string {
  // Start with the M3U header
  let content = "#EXTM3U\n";

  // Split the input by newlines and process each line
  const lines = mediaFiles.split("\n").filter((line) => line.trim() !== "");

  for (const line of lines) {
    const trimmedLine = line.trim();

    // Skip empty lines
    if (!trimmedLine) continue;

    // Extract filename from path (for display purposes)
    const fileName = trimmedLine.split(/[\\/]/).pop() || trimmedLine;

    // Add the EXTINF line (duration and title)
    // For simplicity, we use -1 for duration (unknown) and the filename as title
    content += `#EXTINF:-1,${fileName}\n`;

    // Add the file path or URL
    content += `${trimmedLine}\n`;
  }

  return content;
}

export function parseM3uContent(content: string): string[] {
  const lines = content.split("\n");
  const files: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // Skip empty lines and comments (except EXTINF)
    if (!line || (line.startsWith("#") && !line.startsWith("#EXTINF"))) {
      continue;
    }

    // Skip EXTINF lines, but the next line should be a file
    if (line.startsWith("#EXTINF")) {
      continue;
    }

    // Add file path or URL
    files.push(line);
  }

  return files;
}

export function parseM3uContentWithMetadata(
  content: string,
): Array<{ path: string; title?: string; duration?: number }> {
  const lines = content.split("\n");
  const tracks: Array<{ path: string; title?: string; duration?: number }> = [];
  let currentTitle: string | undefined;
  let currentDuration: number | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // Skip empty lines
    if (!line) continue;

    // Parse EXTINF lines
    if (line.startsWith("#EXTINF:")) {
      const match = line.match(/#EXTINF:(-?\d+),(.*)$/);
      if (match) {
        const duration = parseInt(match[1]);
        currentDuration = duration >= 0 ? duration : undefined;
        currentTitle = match[2] || undefined;
      }
      continue;
    }

    // Skip other comments
    if (line.startsWith("#")) {
      continue;
    }

    // This should be a file path
    tracks.push({
      path: line,
      title: currentTitle,
      duration: currentDuration,
    });

    // Reset for next track
    currentTitle = undefined;
    currentDuration = undefined;
  }

  return tracks;
}

export { generatePlaylistFilenames } from "./playlists/formats";
import { generatePlaylistFilenames } from "./playlists/formats";

/**
 * Validates M3U playlist content
 */
export function validateM3uContent(content: string): {
  isValid: boolean;
  errors: string[];
  trackCount: number;
} {
  const errors: string[] = [];
  let trackCount = 0;

  if (!content.trim()) {
    errors.push("Playlist content is empty");
    return { isValid: false, errors, trackCount: 0 };
  }

  const lines = content.split("\n");
  let hasHeader = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (!line) continue;

    if (line === "#EXTM3U") {
      hasHeader = true;
      continue;
    }

    if (line.startsWith("#EXTINF:")) {
      // Validate EXTINF format
      const match = line.match(/#EXTINF:(-?\d+),(.*)$/);
      if (!match) {
        errors.push(`Invalid EXTINF format at line ${i + 1}: ${line}`);
      }
      continue;
    }

    if (line.startsWith("#")) {
      // Other comments are allowed
      continue;
    }

    // This should be a file path
    trackCount++;

    // Basic path validation
    if (line.includes("..")) {
      errors.push(`Potentially unsafe path at line ${i + 1}: ${line}`);
    }
  }

  if (!hasHeader) {
    errors.push("Missing #EXTM3U header");
  }

  if (trackCount === 0) {
    errors.push("No tracks found in playlist");
  }

  return {
    isValid: errors.length === 0,
    errors,
    trackCount,
  };
}

/**
 * Test function to verify playlist filename generation
 */
export function testPlaylistFilenames() {
  const testCases = [
    "12 Sud Chaudas/Punam",
    "05 Sud Bij/Trij",
    "08 Vad Baras/Teras",
    "03 Sud Ekadashi",
    "Independence Day",
    "10 Sud Choth/Pancham",
  ];

  console.log("Testing playlist filename generation:");
  testCases.forEach((testCase) => {
    const filenames = generatePlaylistFilenames(testCase);
    console.log(`"${testCase}" →`);
    filenames.forEach((filename, index) => {
      console.log(`  ${index + 1}. ${filename}`);
    });
    console.log();
  });
}
