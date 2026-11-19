export interface ComicPage {
  id: string;
  name: string;
  url: string;
  width?: number;
  height?: number;
  mimeType: string;
}

export interface ComicChapter {
  id: string;
  name: string;
  order: number;
  modifiedTime: string;
  pageCount?: number;
}

export interface ComicTagMeta {
  displayTitle?: string;
  parody?: string;
  characters: string[];
  tags: string[];
  summary?: string;
  updatedAt?: number;
  source?: "drive-meta" | "ai" | "manual";
}

export interface ComicSeries {
  id: string;
  title: string;
  displayTitle?: string;
  coverUrl: string;
  chapterCount: number;
  isOneshot: boolean;
  modifiedTime: string;
  chapters: ComicChapter[];
  parody?: string;
  characters?: string[];
  tags?: string[];
  summary?: string;
  sampleImageIds?: string[];
}

export interface ReadingProgress {
  comicId: string;
  comicTitle: string;
  coverUrl: string;
  chapterId: string;
  chapterName: string;
  pageIndex: number;
  totalPages: number;
  scrollRatio: number;
  updatedAt: number;
}

export interface DriveDiagnostic {
  rootFolderId: string;
  rootFolderName?: string;
  authMode: "oauth2" | "service-account";
  serviceAccountEmail?: string;
  totalItemsInRoot: number;
  subFolderCount: number;
  imageFileCount: number;
  otherItemsSample: Array<{ name: string; mimeType: string }>;
  error?: string;
}
