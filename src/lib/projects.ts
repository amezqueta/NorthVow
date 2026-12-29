export interface RecentProject {
	/** Absolute path of its folder. */
	path: string;
	name: string;
}

export interface Projects {
	current: RecentProject;
	/** The others, the last one opened first. */
	recent: RecentProject[];
}

export interface FolderList {
	/** Absolute path. '' is the list of drives on Windows. */
	path: string;
	/** null: there is nothing above. */
	parent: string | null;
	folders: { name: string; path: string; hasProject: boolean }[];
}
