import axios from "axios";
import { getPlaylistFormat, isPlaylistFile, PlaylistFormatId } from "../lib/playlists/formats";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8082/api";

export interface PlaylistInfo {
  name: string;
  nameWithoutExtension: string;
  path: string;
  size: number;
  createdAt: string;
  modifiedAt: string;
}

export interface PlaylistCheckResult {
  found: boolean;
  data: PlaylistInfo[];
  searchedFor: string;
  possibleFilenames: string[];
}

export interface CreatePlaylistRequest {
  name: string;
  tracks: string[];
  savePath: string;
  eventId?: string;
  format?: PlaylistFormatId;
}

export interface CreatePlaylistResponse {
  success: boolean;
  filePath: string;
  message: string;
}

export interface PlaylistContent {
  tracks: string[];
  metadata: {
    name: string;
    path: string;
    trackCount: number;
    totalTracks: number;
    invalidTracks: number;
    format: PlaylistFormatId;
  };
}

export class PlaylistService {
  static async getAllPlaylists(): Promise<{
    playlists: PlaylistInfo[];
    folderPath: string;
    count: number;
  }> {
    try {
      const { data: response } = await axios.get(`${API_BASE_URL}/playlists`);
      return {
        playlists: response.data,
        folderPath: response.folderPath,
        count: response.count,
      };
    } catch (error) {
      throw new Error("Failed to fetch playlists");
    }
  }

  static async checkPlaylistExists(
    playlistName: string,
  ): Promise<PlaylistCheckResult> {
    try {
      const { data: response } = await axios.get(
        `${API_BASE_URL}/playlists/check/${encodeURIComponent(playlistName)}`,
      );
      return {
        found: response.found,
        data: response.data,
        searchedFor: response.searchedFor,
        possibleFilenames: response.possibleFilenames,
      };
    } catch (error) {
      throw new Error("Failed to check playlist existence");
    }
  }

  static async createPlaylist(
    request: CreatePlaylistRequest,
  ): Promise<CreatePlaylistResponse> {
    try {
      const { data: response } = await axios.post(
        `${API_BASE_URL}/playlists/create`,
        request,
      );
      return response;
    } catch (error) {
      throw new Error("Failed to create playlist");
    }
  }

  static async loadPlaylistContent(
    playlistPath: string,
  ): Promise<PlaylistContent> {
    try {
      const { data: response } = await axios.get(
        `${API_BASE_URL}/playlists/content/${encodeURIComponent(playlistPath)}`,
      );
      return response.data;
    } catch (error) {
      throw new Error("Failed to load playlist content");
    }
  }

  static isPlaylistFile(filePath: string): boolean {
    return isPlaylistFile(filePath);
  }

  static getPlaylistType(filePath: string): string {
    return getPlaylistFormat(filePath)?.label || "Unknown";
  }
}
