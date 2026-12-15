import * as FileSystem from 'expo-file-system/legacy';

export type LayerKind = 'image' | 'video' | 'text' | 'paper' | 'pin' | 'line';

export type Keyframe = {
  id: string;
  time: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
};

export type CameraKeyframe = {
  id: string;
  time: number;
  x: number;
  y: number;
  scale: number;
};

export type TimelineClip = {
  id: string;
  kind: 'image' | 'video' | 'text' | 'audio';
  uri?: string;
  label: string;
  track: number;
  start: number;
  duration: number;
};

export type CollageLayer = {
  id: string;
  kind: LayerKind;
  uri?: string;
  text?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  z: number;
  visible: boolean;
  locked: boolean;
  keyframes: Keyframe[];
  parentId?: string;
};

export type Project = {
  id: string;
  title: string;
  updatedAt: string;
  background: string;
  ratio: '16:9' | '9:16' | '1:1';
  layers: CollageLayer[];
  duration: number;
  style: 'clean' | 'scrap' | 'vintage' | 'editorial';
  cameraKeyframes: CameraKeyframe[];
  clips: TimelineClip[];
};

const root = FileSystem.documentDirectory
  ? `${FileSystem.documentDirectory}nexus-projects/`
  : null;

function requireRoot(): string {
  if (!root) throw new Error('Local project storage is unavailable on this device.');
  return root;
}

async function ensureDirectory(uri: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) await FileSystem.makeDirectoryAsync(uri, { intermediates: true });
}

function projectsFile(): string {
  return `${requireRoot()}projects.json`;
}

export async function loadProjects(): Promise<Project[]> {
  const directory = requireRoot();
  await ensureDirectory(directory);
  const file = projectsFile();
  const info = await FileSystem.getInfoAsync(file);
  if (!info.exists) return [];
  const data: unknown = JSON.parse(await FileSystem.readAsStringAsync(file));
  if (!Array.isArray(data)) throw new Error('Saved project data is invalid.');
  return (data as Project[]).map(project => ({
    ...project,
    duration: Number.isFinite(project.duration) ? project.duration : 4,
    style: project.style ?? 'clean',
    cameraKeyframes: Array.isArray(project.cameraKeyframes) ? project.cameraKeyframes : [],
    clips: Array.isArray(project.clips) ? project.clips : [],
    layers: project.layers.map(layer => ({
      ...layer,
      keyframes: Array.isArray(layer.keyframes) ? layer.keyframes : [],
    })),
  }));
}

async function writeProjects(projects: Project[]): Promise<void> {
  await ensureDirectory(requireRoot());
  await FileSystem.writeAsStringAsync(projectsFile(), JSON.stringify(projects));
}

export async function createProject(title = 'مشروع جديد'): Promise<Project> {
  const projects = await loadProjects();
  const project: Project = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    updatedAt: new Date().toISOString(),
    background: '#E9DFC9',
    ratio: '16:9',
    layers: [],
    duration: 4,
    style: 'clean',
    cameraKeyframes: [],
    clips: [],
  };
  await writeProjects([project, ...projects]);
  return project;
}

export async function getProject(id: string): Promise<Project | undefined> {
  return (await loadProjects()).find(project => project.id === id);
}

export async function saveProject(project: Project): Promise<void> {
  const projects = await loadProjects();
  const updated = { ...project, updatedAt: new Date().toISOString() };
  const exists = projects.some(item => item.id === project.id);
  await writeProjects(exists
    ? projects.map(item => item.id === project.id ? updated : item)
    : [updated, ...projects]);
}

export async function duplicateProject(project: Project): Promise<Project> {
  const projects = await loadProjects();
  const copy: Project = {
    ...project,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: `${project.title} - نسخة`,
    updatedAt: new Date().toISOString(),
    layers: project.layers.map(layer => ({
      ...layer,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    })),
  };
  await writeProjects([copy, ...projects]);
  return copy;
}

export async function renameProject(id: string, title: string): Promise<void> {
  const projects = await loadProjects();
  const project = projects.find(item => item.id === id);
  if (!project) throw new Error('Project no longer exists.');
  await writeProjects(projects.map(item => item.id === id
    ? { ...item, title, updatedAt: new Date().toISOString() }
    : item));
}

export async function deleteProject(id: string): Promise<void> {
  await writeProjects((await loadProjects()).filter(project => project.id !== id));
}

export async function copyImageIntoProject(projectId: string, sourceUri: string): Promise<string> {
  const directory = `${requireRoot()}${projectId}/`;
  await ensureDirectory(directory);
  const extension = sourceUri.split('.').pop()?.split(/[?#]/)[0]?.toLowerCase();
  const safeExtension = extension && /^[a-z0-9]{1,5}$/.test(extension) ? extension : 'jpg';
  const destination = `${directory}${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExtension}`;
  await FileSystem.copyAsync({ from: sourceUri, to: destination });
  return destination;
}
