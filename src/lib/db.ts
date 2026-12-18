import localforage from "localforage";
import { v4 as uuidv4 } from "uuid";
import {
  MappingProjectState,
  RigPresetId,
  createDefaultMappingState,
} from "./mappingTypes";

localforage.config({
  name: "AIMuse",
  storeName: "projects_store",
});

export interface Asset {
  id: string;
  projectId: string;
  type: "image" | "video" | "wall";
  url: string; // base64 or blob url
  prompt?: string;
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  coverImage?: string;
  defaultRigPreset?: RigPresetId;
}

export const db = {
  async getProjects(): Promise<Project[]> {
    const projects = (await localforage.getItem<Project[]>("projects")) || [];
    return projects.sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async createProject(
    name: string,
    defaultRigPreset: RigPresetId = "dual-blended",
  ): Promise<Project> {
    const projects = await this.getProjects();
    const newProject: Project = {
      id: uuidv4(),
      name,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      defaultRigPreset,
    };
    projects.push(newProject);
    await localforage.setItem("projects", projects);
    // Initialize mapping state for this project
    const mapping = createDefaultMappingState(
      newProject.id,
      [],
      defaultRigPreset,
    );
    await this.saveMappingState(mapping);
    return newProject;
  },

  async updateProject(
    id: string,
    updates: Partial<Project>,
  ): Promise<Project | null> {
    const projects = await this.getProjects();
    const index = projects.findIndex((p) => p.id === id);
    if (index === -1) return null;

    projects[index] = { ...projects[index], ...updates, updatedAt: Date.now() };
    await localforage.setItem("projects", projects);
    return projects[index];
  },

  async deleteProject(id: string): Promise<void> {
    const projects = await this.getProjects();
    await localforage.setItem(
      "projects",
      projects.filter((p) => p.id !== id),
    );

    const allAssets = (await localforage.getItem<Asset[]>("assets")) || [];
    await localforage.setItem(
      "assets",
      allAssets.filter((a) => a.projectId !== id),
    );

    await localforage.removeItem(`mapping_${id}`);
  },

  async getAssets(projectId: string): Promise<Asset[]> {
    const assets = (await localforage.getItem<Asset[]>("assets")) || [];
    return assets
      .filter((a) => a.projectId === projectId)
      .sort((a, b) => b.createdAt - a.createdAt);
  },

  async addAsset(
    projectId: string,
    type: Asset["type"],
    url: string,
    prompt?: string,
  ): Promise<Asset> {
    const assets = (await localforage.getItem<Asset[]>("assets")) || [];
    const newAsset: Asset = {
      id: uuidv4(),
      projectId,
      type,
      url,
      prompt,
      createdAt: Date.now(),
    };
    assets.push(newAsset);
    await localforage.setItem("assets", assets);

    const projects = await this.getProjects();
    const project = projects.find((p) => p.id === projectId);
    if (project) {
      if (!project.coverImage && type === "image") {
        await this.updateProject(projectId, { coverImage: url });
      } else {
        await this.updateProject(projectId, {});
      }
    }

    return newAsset;
  },

  async deleteAsset(id: string): Promise<void> {
    const assets = (await localforage.getItem<Asset[]>("assets")) || [];
    await localforage.setItem(
      "assets",
      assets.filter((a) => a.id !== id),
    );
  },

  async getMappingState(
    projectId: string,
    assets?: Asset[],
    fallbackPreset?: RigPresetId,
  ): Promise<MappingProjectState> {
    const saved = await localforage.getItem<MappingProjectState>(
      `mapping_${projectId}`,
    );
    if (saved && saved.screens && saved.layers) {
      return saved;
    }
    const projectAssets = assets ?? (await this.getAssets(projectId));
    const fresh = createDefaultMappingState(
      projectId,
      projectAssets,
      fallbackPreset ?? "dual-blended",
    );
    await localforage.setItem(`mapping_${projectId}`, fresh);
    return fresh;
  },

  async saveMappingState(state: MappingProjectState): Promise<void> {
    await localforage.setItem(`mapping_${state.projectId}`, {
      ...state,
      updatedAt: Date.now(),
    });
  },
};
