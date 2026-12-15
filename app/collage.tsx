import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CollageLayer, CameraKeyframe, Keyframe, TimelineClip, copyImageIntoProject, createProject, getProject, Project, saveProject } from '../lib/projects';
import { cutoutImage } from 'nexus-renderer';

const PRESETS = [
  { id: 'scrap', name: 'سكراب بوك', background: '#E9DFC9' },
  { id: 'board', name: 'لوحة تحقيق', background: '#6F5947' },
  { id: 'editorial', name: 'مجلة', background: '#F2F0EB' },
  { id: 'film', name: 'سينمائي', background: '#17191F' },
  { id: 'paper', name: 'قصاصات', background: '#E7EAF0' },
  { id: 'documentary', name: 'وثائقي', background: '#263447' },
];

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function interpolateFrames(layer: CollageLayer, time: number): Partial<CollageLayer> {
  if (!layer.keyframes.length) return {};
  const frames = [...layer.keyframes].sort((a, b) => a.time - b.time);
  if (time <= frames[0].time) return frames[0];
  const last = frames[frames.length - 1];
  if (time >= last.time) return last;
  const nextIndex = frames.findIndex(frame => frame.time >= time);
  const previous = frames[nextIndex - 1];
  const next = frames[nextIndex];
  const span = next.time - previous.time;
  const progress = span === 0 ? 1 : (time - previous.time) / span;
  const eased = progress * progress * (3 - 2 * progress);
  const interpolate = (from: number, to: number) => from + (to - from) * eased;
  return {
    x: interpolate(previous.x, next.x),
    y: interpolate(previous.y, next.y),
    w: interpolate(previous.w, next.w),
    h: interpolate(previous.h, next.h),
    rotation: interpolate(previous.rotation, next.rotation),
    opacity: interpolate(previous.opacity, next.opacity),
  };
}

function interpolateCamera(frames: CameraKeyframe[], time: number) {
  if (!frames.length) return { x: 0, y: 0, scale: 1 };
  const ordered = [...frames].sort((a, b) => a.time - b.time);
  if (time <= ordered[0].time) return ordered[0];
  const last = ordered[ordered.length - 1];
  if (time >= last.time) return last;
  const nextIndex = ordered.findIndex(frame => frame.time >= time);
  const previous = ordered[nextIndex - 1];
  const next = ordered[nextIndex];
  const progress = (time - previous.time) / (next.time - previous.time);
  const eased = progress * progress * (3 - 2 * progress);
  const blend = (a: number, b: number) => a + (b - a) * eased;
  return { x: blend(previous.x, next.x), y: blend(previous.y, next.y), scale: blend(previous.scale, next.scale) };
}

function CanvasLayerView({
  layer,
  selected,
  canvasWidth,
  canvasHeight,
  onSelect,
  onMove,
  renderState,
}: {
  layer: CollageLayer;
  selected: boolean;
  canvasWidth: number;
  canvasHeight: number;
  onSelect: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
  renderState?: Partial<CollageLayer>;
}) {
  const rendered = { ...layer, ...renderState };
  layer = rendered;
  const start = useRef({ x: layer.x, y: layer.y });
  const position = useRef({ x: layer.x, y: layer.y });
  position.current = { x: layer.x, y: layer.y };
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => !layer.locked && Math.abs(gesture.dx) + Math.abs(gesture.dy) > 4,
    onPanResponderGrant: () => {
      start.current = position.current;
      onSelect(layer.id);
    },
    onPanResponderMove: (_, gesture) => onMove(
      layer.id,
      start.current.x + gesture.dx / canvasWidth * 100,
      start.current.y + gesture.dy / canvasHeight * 100,
    ),
  }), [canvasHeight, canvasWidth, layer.id, layer.locked, onMove, onSelect]);

  if (!layer.visible) return null;
  const layerStyle = {
    position: 'absolute' as const,
    left: `${layer.x}%` as `${number}%`,
    top: `${layer.y}%` as `${number}%`,
    width: `${layer.w}%` as `${number}%`,
    height: layer.kind === 'text' ? undefined : `${layer.h}%` as `${number}%`,
    opacity: layer.opacity,
    transform: [{ rotate: `${layer.rotation}deg` }],
  };

  return (
    <Pressable
      {...responder.panHandlers}
      onPress={() => onSelect(layer.id)}
      style={[
        layerStyle,
        layer.kind === 'image' && c.imageLayer,
        layer.kind === 'video' && c.imageLayer,
        layer.kind === 'paper' && c.paperLayer,
        layer.kind === 'text' && c.textLayer,
        layer.kind === 'pin' && c.pinLayer,
        layer.kind === 'line' && c.lineLayer,
        selected && c.selectedLayer,
      ]}
    >
      {layer.kind === 'image' && layer.uri
        ? <Image source={{ uri: layer.uri }} style={c.image} />
        : null}
      {layer.kind === 'video' && <View style={c.videoLayer}><Text style={c.videoLayerText}>فيديو</Text></View>}
      {layer.kind === 'text' && <Text numberOfLines={4} style={c.canvasText}>{layer.text}</Text>}
      {layer.kind === 'paper' && <View style={c.paperInner}><Text style={c.paperText}>ملاحظة</Text></View>}
      {layer.kind === 'pin' && <View style={c.pin} />}
      {layer.kind === 'line' && <View style={c.string} />}
    </Pressable>
  );
}

export default function CollageStudio() {
  const router = useRouter();
  const { projectId, asset, template } = useLocalSearchParams<{ projectId?: string; asset?: string; template?: string }>();
  const { width: screenWidth } = useWindowDimensions();
  const canvasWidth = Math.min(screenWidth - 36, 520);
  const [project, setProject] = useState<Project | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [tab, setTab] = useState<'add' | 'style' | 'layers' | 'motion' | 'timeline'>('add');
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [caption, setCaption] = useState('عنوان القصة');
  const [presetId, setPresetId] = useState('scrap');
  const [loading, setLoading] = useState(true);
  const selected = project?.layers.find(layer => layer.id === selectedId);
  const orderedLayers = useMemo(
    () => [...(project?.layers ?? [])].sort((a, b) => a.z - b.z),
    [project?.layers],
  );
  const canvasHeight = project?.ratio === '9:16'
    ? canvasWidth * 16 / 9
    : project?.ratio === '1:1' ? canvasWidth : canvasWidth * 9 / 16;
  const camera = interpolateCamera(project?.cameraKeyframes ?? [], playhead);

  useEffect(() => {
    let active = true;
    async function openProject() {
      try {
        const existing = projectId ? await getProject(projectId) : undefined;
        const next = existing ?? await createProject();
        if (active) {
          let opened = { ...next };
          if (template) {
            const templateStyles: Record<string, { background: string; ratio: '16:9' | '9:16' | '1:1'; style: Project['style'] }> = {
              scrapbook: { background: '#E9DFC9', ratio: '16:9', style: 'scrap' },
              vintage: { background: '#E9DFC9', ratio: '16:9', style: 'vintage' },
              documentary: { background: '#263447', ratio: '16:9', style: 'clean' },
              board: { background: '#6F5947', ratio: '16:9', style: 'vintage' },
              film: { background: '#17191F', ratio: '16:9', style: 'editorial' },
              paper: { background: '#E7EAF0', ratio: '1:1', style: 'scrap' },
              journal: { background: '#F2F0EB', ratio: '9:16', style: 'editorial' },
              newspaper: { background: '#D8D2C4', ratio: '16:9', style: 'vintage' },
            };
            const value = templateStyles[template] ?? templateStyles.scrap;
            opened = { ...opened, background: value.background, ratio: value.ratio, style: value.style };
          }
          if (asset) {
            const kind: CollageLayer['kind'] = asset === 'text' ? 'text' : asset === 'paper' ? 'paper' : asset === 'pin' ? 'pin' : asset === 'line' ? 'line' : 'paper';
            const layer: CollageLayer = {
              id: makeId(),
              kind,
              text: kind === 'text' ? 'عنوان القصة' : undefined,
              x: 20,
              y: 25,
              w: kind === 'text' ? 60 : kind === 'line' ? 60 : 35,
              h: kind === 'text' ? 14 : kind === 'line' ? 2 : 35,
              rotation: kind === 'line' ? -8 : 0,
              opacity: 1,
              z: opened.layers.length,
              visible: true,
              locked: false,
              keyframes: [],
            };
            opened = { ...opened, layers: [...opened.layers, layer] };
          }
          setProject(opened);
          setPresetId(PRESETS.find(preset => preset.background === opened.background)?.id ?? '');
        }
      } catch {
        Alert.alert('تعذر فتح المشروع', 'لم نتمكن من قراءة المشروع المحفوظ.');
        if (active) router.back();
      } finally {
        if (active) setLoading(false);
      }
    }
    void openProject();
    return () => { active = false; };
  }, [asset, projectId, router, template]);

  useEffect(() => {
    if (!project || loading) return;
    const timer = setTimeout(() => {
      void saveProject(project).catch(() => {
        Alert.alert('تعذر حفظ المشروع', 'لم نتمكن من حفظ آخر التغييرات على الجهاز.');
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [loading, project]);

  useEffect(() => {
    if (!playing || !project) return;
    const startedAt = Date.now();
    const startTime = playhead;
    const timer = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      const next = startTime + elapsed;
      if (next >= project.duration) {
        setPlayhead(project.duration);
        setPlaying(false);
        return;
      }
      setPlayhead(next);
    }, 30);
    return () => clearInterval(timer);
  }, [playing, project]);

  const updateLayer = useCallback((id: string, updates: Partial<CollageLayer>) => {
    setProject(current => current ? {
      ...current,
      layers: current.layers.map(layer => layer.id === id ? { ...layer, ...updates } : layer),
    } : current);
  }, []);

  const moveLayer = useCallback((id: string, x: number, y: number) => {
    setProject(current => current ? {
      ...current,
      layers: current.layers.map(layer => layer.id === id && !layer.locked
        ? { ...layer, x: Math.max(0, Math.min(100 - layer.w, x)), y: Math.max(0, Math.min(100 - layer.h, y)) }
        : layer),
    } : current);
  }, []);

  async function addImages() {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('إذن الصور', 'اسمح بالوصول إلى الصور لاختيار عناصر الكولاج.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 0.9,
        selectionLimit: 12,
      });
      if (result.canceled || !project) return;
      const added: CollageLayer[] = [];
      const clips: TimelineClip[] = [];
      for (const [index, asset] of result.assets.entries()) {
        const uri = await copyImageIntoProject(project.id, asset.uri);
        const layerId = makeId();
        added.push({
          id: layerId,
          kind: 'image',
          uri,
          x: 7 + (index % 3) * 25,
          y: 8 + (index % 2) * 34,
          w: 42,
          h: 42,
          rotation: index % 2 ? 3 : -3,
          opacity: 1,
          z: project.layers.length + index,
          visible: true,
          locked: false,
          keyframes: [],
        });
        clips.push({
          id: makeId(),
          kind: 'image',
          uri,
          label: asset.fileName ?? `صورة ${index + 1}`,
          track: 0,
          start: index * 0.5,
          duration: project.duration,
        });
      }
      setProject(current => current ? { ...current, layers: [...current.layers, ...added], clips: [...current.clips, ...clips] } : current);
      if (added[0]) setSelectedId(added[0].id);
    } catch {
      Alert.alert('تعذر استيراد الصور', 'لم نتمكن من نسخ الصور إلى ملفات المشروع.');
    }
  }

  async function importMedia(kind: 'video' | 'audio') {
    if (!project) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: kind === 'video' ? 'video/*' : 'audio/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const clip: TimelineClip = {
        id: makeId(),
        kind,
        uri: asset.uri,
        label: asset.name,
        track: kind === 'video' ? 0 : 2,
        start: 0,
        duration: project.duration,
      };
      if (kind === 'video') {
        const layer: CollageLayer = {
          id: makeId(),
          kind: 'video',
          uri: asset.uri,
          x: 10,
          y: 10,
          w: 80,
          h: 80,
          rotation: 0,
          opacity: 1,
          z: project.layers.length,
          visible: true,
          locked: false,
          keyframes: [],
        };
        setProject({ ...project, layers: [...project.layers, layer], clips: [...project.clips, clip] });
        setSelectedId(layer.id);
      } else {
        setProject({ ...project, clips: [...project.clips, clip] });
      }
      setTab('timeline');
    } catch {
      Alert.alert('تعذر الاستيراد', 'لم نتمكن من استيراد الملف المحدد.');
    }
  }

  function addLayer(kind: CollageLayer['kind']) {
    if (!project) return;
    const layer: CollageLayer = {
      id: makeId(),
      kind,
      text: kind === 'text' ? caption : undefined,
      x: kind === 'text' ? 12 : kind === 'pin' ? 48 : kind === 'line' ? 18 : 8,
      y: kind === 'text' ? 72 : kind === 'pin' ? 10 : kind === 'line' ? 50 : 8,
      w: kind === 'text' ? 76 : kind === 'pin' ? 5 : kind === 'line' ? 64 : 84,
      h: kind === 'text' ? 14 : kind === 'pin' ? 5 : kind === 'line' ? 2 : 84,
      rotation: kind === 'line' ? -8 : 0,
      opacity: 1,
      z: project.layers.length,
      visible: true,
      locked: false,
      keyframes: [],
    };
    setProject({
      ...project,
      layers: [...project.layers, layer],
      clips: kind === 'text' ? [
        ...project.clips,
        { id: makeId(), kind: 'text', label: layer.text ?? 'نص', track: 1, start: 0, duration: project.duration },
      ] : project.clips,
    });
    setSelectedId(layer.id);
  }

  function duplicateLayer(layer: CollageLayer) {
    const copy = { ...layer, id: makeId(), x: Math.min(layer.x + 5, 100 - layer.w), y: Math.min(layer.y + 5, 100 - layer.h), z: project?.layers.length ?? layer.z + 1 };
    setProject(current => current ? { ...current, layers: [...current.layers, copy] } : current);
    setSelectedId(copy.id);
  }

  function adjustLayer(key: 'w' | 'rotation' | 'opacity', amount: number) {
    if (!selected) return;
    const limit = key === 'opacity' ? 1 : key === 'rotation' ? 180 : 100;
    const minimum = key === 'opacity' ? 0.1 : key === 'rotation' ? -180 : 5;
    if (key === 'w') {
      const size = Math.max(minimum, Math.min(limit, selected.w + amount));
      updateLayer(selected.id, { w: size, h: Math.max(1, Math.min(100, selected.h * size / selected.w)) });
      return;
    }
    const next = key === 'opacity'
      ? Math.round((selected.opacity + amount) * 10) / 10
      : selected.rotation + amount;
    updateLayer(selected.id, { [key]: Math.max(minimum, Math.min(limit, next)) });
  }

  function changeLayerOrder(direction: 'front' | 'back') {
    if (!selected || !project) return;
    const values = project.layers.map(layer => layer.z);
    const z = direction === 'front'
      ? Math.max(...values) + 1
      : Math.min(...values) - 1;
    updateLayer(selected.id, { z });
  }

  async function runAutoCutout() {
    if (!selected?.uri) {
      Alert.alert('اختر صورة', 'حدد طبقة صورة قبل تشغيل الفصل التلقائي.');
      return;
    }
    try {
      const result = await cutoutImage({
        uri: selected.uri,
        outputName: `${project?.id ?? 'nexus'}-cutout`,
      });
      updateLayer(selected.id, { uri: result.uri });
      Alert.alert('تم الفصل', 'أصبح العنصر شفافًا وخلفيته مفصولة كطبقة PNG.');
    } catch (error) {
      Alert.alert(
        'تعذر الفصل',
        error instanceof Error ? error.message : 'الجيل الحالي للجهاز أو النموذج غير متاح.',
      );
    }
  }

  function applySmartLayout(layout: 'balanced' | 'storyboard' | 'editorial') {
    if (!project || project.layers.length === 0) return;
    const count = project.layers.length;
    const positions = layout === 'balanced'
      ? project.layers.map((_, index) => {
          const columns = count === 1 ? 1 : count <= 4 ? 2 : 3;
          const row = Math.floor(index / columns);
          const column = index % columns;
          const rows = Math.ceil(count / columns);
          return {
            x: 4 + column * (92 / columns),
            y: 4 + row * (92 / rows),
            w: 84 / columns,
            h: 84 / rows,
          };
        })
      : layout === 'storyboard'
        ? project.layers.map((_, index) => ({
            x: 6,
            y: 5 + index * (78 / Math.max(count, 1)),
            w: 88,
            h: 52 / Math.max(count, 1),
          }))
        : project.layers.map((_, index) => ({
            x: index % 2 === 0 ? 7 : 48,
            y: index < 2 ? 8 : 42 + (index % 2) * 8,
            w: 45,
            h: index === 0 ? 42 : 32,
          }));
    setProject({
      ...project,
      layers: project.layers.map((layer, index) => ({
        ...layer,
        ...positions[index],
        rotation: layout === 'balanced' ? 0 : layer.rotation,
      })),
    });
  }

  function applyMotionPreset(preset: 'fade' | 'slide' | 'zoom' | 'spin') {
    if (!selected || !project) return;
    const start: Keyframe = {
      id: makeId(),
      time: 0,
      x: selected.x,
      y: selected.y,
      w: selected.w,
      h: selected.h,
      rotation: selected.rotation,
      opacity: selected.opacity,
    };
    const end: Keyframe = {
      id: makeId(),
      time: project.duration,
      x: preset === 'slide' ? Math.min(selected.x + 18, 100 - selected.w) : selected.x,
      y: preset === 'slide' ? selected.y : selected.y,
      w: preset === 'zoom' ? Math.min(selected.w * 1.25, 100) : selected.w,
      h: preset === 'zoom' ? Math.min(selected.h * 1.25, 100) : selected.h,
      rotation: preset === 'spin' ? selected.rotation + 360 : selected.rotation,
      opacity: selected.opacity,
    };
    const startFrame = preset === 'fade' ? { ...start, opacity: 0 } : preset === 'slide' ? { ...start, x: Math.max(0, selected.x - 18) } : preset === 'zoom' ? { ...start, w: selected.w * 0.75, h: selected.h * 0.75 } : { ...start, rotation: selected.rotation - 360 };
    updateLayer(selected.id, { keyframes: [startFrame, end] });
  }

  function captureCameraKeyframe() {
    if (!project) return;
    const frame: CameraKeyframe = {
      id: makeId(),
      time: Math.round(playhead * 10) / 10,
      x: camera.x,
      y: camera.y,
      scale: camera.scale,
    };
    const frames = [...project.cameraKeyframes.filter(item => Math.abs(item.time - frame.time) > 0.05), frame]
      .sort((a, b) => a.time - b.time);
    setProject({ ...project, cameraKeyframes: frames });
  }

  function applyCameraPreset(preset: 'push' | 'pan-right' | 'pan-left') {
    if (!project) return;
    const from: CameraKeyframe = { id: makeId(), time: 0, x: 0, y: 0, scale: preset === 'push' ? 1 : 1.08 };
    const to: CameraKeyframe = {
      id: makeId(),
      time: project.duration,
      x: preset === 'pan-right' ? -8 : preset === 'pan-left' ? 8 : 0,
      y: 0,
      scale: preset === 'push' ? 1.18 : 1.08,
    };
    setProject({ ...project, cameraKeyframes: [from, to] });
  }

  function captureKeyframe() {
    if (!selected) return;
    const frame: Keyframe = {
      id: makeId(),
      time: Math.round(playhead * 10) / 10,
      x: selected.x,
      y: selected.y,
      w: selected.w,
      h: selected.h,
      rotation: selected.rotation,
      opacity: selected.opacity,
    };
    const frames = [...selected.keyframes.filter(item => Math.abs(item.time - frame.time) > 0.05), frame]
      .sort((a, b) => a.time - b.time);
    updateLayer(selected.id, { keyframes: frames });
  }

  function removeKeyframe(frameId: string) {
    if (!selected) return;
    updateLayer(selected.id, { keyframes: selected.keyframes.filter(frame => frame.id !== frameId) });
  }

  function splitSelectedClip() {
    if (!project || !selectedClipId) return;
    const clip = project.clips.find(item => item.id === selectedClipId);
    if (!clip) return;
    const localTime = playhead - clip.start;
    if (localTime <= 0.1 || localTime >= clip.duration - 0.1) return;
    const left = { ...clip, duration: localTime };
    const right: TimelineClip = {
      ...clip,
      id: makeId(),
      label: `${clip.label} · مقطع 2`,
      start: clip.start + localTime,
      duration: clip.duration - localTime,
    };
    setProject({
      ...project,
      clips: project.clips.map(item => item.id === clip.id ? left : item).concat(right),
    });
  }

  function trimSelectedClip(direction: 'start' | 'end') {
    if (!project || !selectedClipId) return;
    setProject({
      ...project,
      clips: project.clips.map(clip => {
        if (clip.id !== selectedClipId) return clip;
        if (direction === 'start') {
          const delta = Math.min(0.5, Math.max(0, clip.duration - 0.5));
          return { ...clip, start: clip.start + delta, duration: clip.duration - delta };
        }
        return { ...clip, duration: Math.max(0.5, clip.duration - 0.5) };
      }),
    });
  }

  if (loading || !project) {
    return <View style={c.loading}><Text style={c.loadingText}>جارٍ فتح المشروع…</Text></View>;
  }

  return (
    <ScrollView style={c.page} contentContainerStyle={c.content} keyboardShouldPersistTaps="handled">
      <View style={c.header}>
        <Pressable onPress={() => router.back()} style={c.backButton}><Text style={c.backText}>رجوع</Text></Pressable>
        <View style={c.headerInfo}>
          <Text style={c.brand}>NEXUS <Text style={c.accent}>COLLAGE</Text></Text>
          <Text numberOfLines={1} style={c.projectName}>{project.title}</Text>
        </View>
        <View style={c.headerActions}>
          <Pressable onPress={() => router.push({ pathname: '/export', params: { projectId: project.id } })} style={c.exportButton}>
            <Text style={c.exportText}>تصدير</Text>
          </Pressable>
          <View style={c.saved}><View style={c.savedDot} /><Text style={c.savedText}>حفظ</Text></View>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={c.presets}>
        {PRESETS.map(preset => (
          <Pressable
            key={preset.id}
            onPress={() => { setPresetId(preset.id); setProject({ ...project, background: preset.background }); }}
            style={[c.preset, presetId === preset.id && c.presetActive]}
          >
            <View style={[c.swatch, { backgroundColor: preset.background }]} />
            <Text style={c.presetName}>{preset.name}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={c.canvasHead}>
        <Text style={c.section}>لوحة العمل</Text>
        <Text style={c.hint}>{project.layers.length} طبقة · اسحب لتحريكها</Text>
      </View>
      <View
        style={[
          c.canvas,
          {
            width: canvasWidth,
            height: canvasHeight,
            backgroundColor: project.background,
            transform: [
              { translateX: camera.x },
              { translateY: camera.y },
              { scale: camera.scale },
            ],
          },
        ]}
      >
        {orderedLayers.map(layer => {
          let renderState = interpolateFrames(layer, playhead);
          if (layer.parentId) {
            const parent = project.layers.find(item => item.id === layer.parentId);
            if (parent) {
              const parentFrame = interpolateFrames(parent, playhead);
              const childFrame = renderState;
              renderState = {
                ...childFrame,
                x: (typeof childFrame.x === 'number' ? childFrame.x : layer.x) + (typeof parentFrame.x === 'number' ? parentFrame.x - parent.x : 0),
                y: (typeof childFrame.y === 'number' ? childFrame.y : layer.y) + (typeof parentFrame.y === 'number' ? parentFrame.y - parent.y : 0),
              };
            }
          }
          return (
            <CanvasLayerView
              key={layer.id}
              layer={layer}
              selected={selectedId === layer.id}
              canvasWidth={canvasWidth}
              canvasHeight={canvasHeight}
              onSelect={setSelectedId}
              onMove={moveLayer}
              renderState={renderState}
            />
          );
        })}
        {project.layers.length === 0 && (
          <View pointerEvents="none" style={c.canvasEmpty}>
            <Text style={c.emptyIcon}>＋</Text>
            <Text style={c.emptyText}>أضف صوراً أو نصوصاً لبناء الكولاج</Text>
          </View>
        )}
      </View>

      <View style={c.tabs}>
        {(['add', 'style', 'layers', 'motion', 'timeline'] as const).map(item => (
          <Pressable key={item} onPress={() => setTab(item)} style={[c.tab, tab === item && c.tabActive]}>
            <Text style={[c.tabText, tab === item && c.tabTextActive]}>
              {item === 'add' ? 'إضافة' : item === 'style' ? 'التنسيق' : item === 'layers' ? 'الطبقات' : item === 'motion' ? 'الحركة' : 'الخط الزمني'}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'add' && (
        <View style={c.panel}>
          <View style={c.addGrid}>
            <Pressable style={c.addButton} onPress={() => void addImages()}><Text style={c.addIcon}>▧</Text><Text style={c.addLabel}>صور</Text></Pressable>
            <Pressable style={c.addButton} onPress={() => addLayer('text')}><Text style={c.addIcon}>T</Text><Text style={c.addLabel}>نص</Text></Pressable>
            <Pressable style={c.addButton} onPress={() => addLayer('paper')}><Text style={c.addIcon}>▤</Text><Text style={c.addLabel}>ورقة</Text></Pressable>
            <Pressable style={c.addButton} onPress={() => addLayer('pin')}><Text style={c.addIcon}>●</Text><Text style={c.addLabel}>دبوس</Text></Pressable>
            <Pressable style={c.addButton} onPress={() => addLayer('line')}><Text style={c.addIcon}>／</Text><Text style={c.addLabel}>خيط</Text></Pressable>
            <Pressable style={c.addButton} onPress={() => void importMedia('video')}><Text style={c.addIcon}>▶</Text><Text style={c.addLabel}>فيديو</Text></Pressable>
            <Pressable style={c.addButton} onPress={() => void importMedia('audio')}><Text style={c.addIcon}>♫</Text><Text style={c.addLabel}>صوت</Text></Pressable>
            <Pressable
              style={c.addButton}
              onPress={() => void runAutoCutout()}
            >
              <Text style={c.addIcon}>✂</Text><Text style={c.addLabel}>قص تلقائي*</Text>
            </Pressable>
          </View>
          <TextInput value={caption} onChangeText={setCaption} placeholder="اكتب النص قبل إضافته" placeholderTextColor="#7F899C" style={c.input} />
          <Text style={c.hint}>المس الطبقة لتحديدها، واسحبها إلى مكانها.</Text>
        </View>
      )}

      {tab === 'style' && (
        <View style={c.panel}>
          <Text style={c.label}>نسبة أبعاد اللوحة</Text>
          <View style={c.chips}>
            {(['16:9', '9:16', '1:1'] as const).map(ratio => (
              <Pressable key={ratio} onPress={() => setProject({ ...project, ratio })} style={[c.chip, project.ratio === ratio && c.chipOn]}>
                <Text style={c.chipText}>{ratio}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={c.label}>لون الخلفية</Text>
          <View style={c.chips}>
            {PRESETS.map(preset => (
              <Pressable key={preset.id} onPress={() => { setPresetId(preset.id); setProject({ ...project, background: preset.background }); }} style={[c.color, { backgroundColor: preset.background, borderColor: project.background === preset.background ? '#A58CFF' : '#50596B' }]} />
            ))}
          </View>
          <Text style={c.label}>Smart Layout</Text>
          <View style={c.controlRow}>
            <Pressable style={c.chip} onPress={() => applySmartLayout('balanced')}><Text style={c.chipText}>توزيع متوازن</Text></Pressable>
            <Pressable style={c.chip} onPress={() => applySmartLayout('storyboard')}><Text style={c.chipText}>لوحة قصة</Text></Pressable>
            <Pressable style={c.chip} onPress={() => applySmartLayout('editorial')}><Text style={c.chipText}>مجلة</Text></Pressable>
          </View>
          <Text style={c.label}>Style Generator</Text>
          <View style={c.controlRow}>
            {([
              ['clean', 'نظيف'],
              ['scrap', 'قصاصات'],
              ['vintage', 'قديم'],
              ['editorial', 'مجلة'],
            ] as const).map(([style, label]) => (
              <Pressable
                key={style}
                onPress={() => setProject({
                  ...project,
                  style,
                  background: style === 'vintage' ? '#E9DFC9' : style === 'editorial' ? '#F2F0EB' : style === 'scrap' ? '#D8C7A8' : '#263447',
                })}
                style={[c.chip, project.style === style && c.chipOn]}
              >
                <Text style={c.chipText}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {selected && <>
            <Text style={c.label}>حجم الطبقة</Text>
            <View style={c.controlRow}>
              <Pressable style={c.chip} onPress={() => adjustLayer('w', -5)}><Text style={c.chipText}>− تصغير</Text></Pressable>
              <Pressable style={c.chip} onPress={() => adjustLayer('w', 5)}><Text style={c.chipText}>تكبير ＋</Text></Pressable>
            </View>
            <Text style={c.label}>الدوران</Text>
            <View style={c.controlRow}>
              <Pressable style={c.chip} onPress={() => adjustLayer('rotation', -15)}><Text style={c.chipText}>↶ 15°</Text></Pressable>
              <Pressable style={c.chip} onPress={() => adjustLayer('rotation', 15)}><Text style={c.chipText}>15° ↷</Text></Pressable>
            </View>
            <Text style={c.label}>الشفافية</Text>
            <View style={c.controlRow}>
              <Pressable style={c.chip} onPress={() => adjustLayer('opacity', -0.1)}><Text style={c.chipText}>−</Text></Pressable>
              <Text style={c.opacityValue}>{Math.round(selected.opacity * 100)}%</Text>
              <Pressable style={c.chip} onPress={() => adjustLayer('opacity', 0.1)}><Text style={c.chipText}>＋</Text></Pressable>
            </View>
          </>}
        </View>
      )}

      {tab === 'layers' && (
        <View style={c.panel}>
          {orderedLayers.slice().reverse().map((layer, index) => (
            <Pressable key={layer.id} onPress={() => setSelectedId(layer.id)} style={[c.layerRow, selectedId === layer.id && c.layerSelected]}>
              <Text numberOfLines={1} style={c.layerName}>
                {layer.kind === 'image' ? 'صورة' : layer.kind === 'text' ? layer.text : layer.kind === 'paper' ? 'ورقة' : layer.kind === 'pin' ? 'دبوس' : 'خيط'} {index + 1}
              </Text>
              <Text style={c.layerState}>{layer.locked ? 'مقفولة' : layer.visible ? 'ظاهرة' : 'مخفية'}</Text>
            </Pressable>
          ))}
          {orderedLayers.length === 0 && <Text style={c.hint}>أضف طبقة لعرض أدواتها.</Text>}
          {selected && (
            <>
              <View style={c.controlRow}>
                <Pressable style={c.chip} onPress={() => updateLayer(selected.id, { visible: !selected.visible })}><Text style={c.chipText}>{selected.visible ? 'إخفاء' : 'إظهار'}</Text></Pressable>
                <Pressable style={c.chip} onPress={() => updateLayer(selected.id, { locked: !selected.locked })}><Text style={c.chipText}>{selected.locked ? 'فتح القفل' : 'قفل'}</Text></Pressable>
                <Pressable style={c.chip} onPress={() => duplicateLayer(selected)}><Text style={c.chipText}>نسخ</Text></Pressable>
              </View>
              <View style={c.controlRow}>
                <Pressable style={c.chip} onPress={() => changeLayerOrder('front')}><Text style={c.chipText}>للأمام ↑</Text></Pressable>
                <Pressable style={c.chip} onPress={() => changeLayerOrder('back')}><Text style={c.chipText}>للخلف ↓</Text></Pressable>
                <Pressable style={c.chip} onPress={() => { setProject({ ...project, layers: project.layers.filter(layer => layer.id !== selected.id) }); setSelectedId(null); }}><Text style={c.deleteText}>حذف</Text></Pressable>
              </View>
              <Text style={c.label}>Layer Parenting</Text>
              <View style={c.controlRow}>
                {project.layers.filter(layer => layer.id !== selected.id).map(parent => (
                  <Pressable
                    key={parent.id}
                    style={[c.chip, selected.parentId === parent.id && c.chipOn]}
                    onPress={() => updateLayer(selected.id, { parentId: selected.parentId === parent.id ? undefined : parent.id })}
                  >
                    <Text style={c.chipText}>{selected.parentId === parent.id ? '✓ ' : ''}ربط بـ {parent.kind === 'text' ? 'النص' : parent.kind === 'image' ? 'الصورة' : 'طبقة'}</Text>
                  </Pressable>
                ))}
                {selected.parentId && (
                  <Pressable style={c.chip} onPress={() => updateLayer(selected.id, { parentId: undefined })}>
                    <Text style={c.chipText}>فصل المجموعة</Text>
                  </Pressable>
                )}
              </View>
              {selected.kind === 'text' && (
                <TextInput value={selected.text} onChangeText={text => updateLayer(selected.id, { text })} placeholder="تحرير النص" placeholderTextColor="#7F899C" style={c.input} />
              )}
            </>
          )}
        </View>
      )}

      {tab === 'motion' && (
        <View style={c.panel}>
          <Text style={c.label}>مدة المشهد: {project.duration} ثوانٍ</Text>
          <View style={c.chips}>
            {[2, 3, 4, 5, 6, 8, 10].map(duration => (
              <Pressable
                key={duration}
                onPress={() => {
                  setProject({ ...project, duration });
                  setPlayhead(current => Math.min(current, duration));
                }}
                style={[c.chip, project.duration === duration && c.chipOn]}
              >
                <Text style={c.chipText}>{duration}s</Text>
              </Pressable>
            ))}
          </View>

          <View style={c.controlRow}>
            <Pressable
              style={[c.chip, c.chipOn]}
              onPress={() => {
                if (playhead >= project.duration) setPlayhead(0);
                setPlaying(current => !current);
              }}
            >
              <Text style={c.chipText}>{playing ? 'إيقاف مؤقت' : 'تشغيل المعاينة'}</Text>
            </Pressable>
            <Pressable style={c.chip} onPress={() => { setPlaying(false); setPlayhead(0); }}>
              <Text style={c.chipText}>إلى البداية</Text>
            </Pressable>
          </View>

          <Text style={c.label}>رأس التشغيل: {playhead.toFixed(1)}s / {project.duration}s</Text>
          <View style={c.timeline}>
            {[0, 0.25, 0.5, 0.75, 1].map(position => (
              <Pressable
                key={position}
                onPress={() => { setPlaying(false); setPlayhead(project.duration * position); }}
                style={[c.timelineMarker, { left: `${position * 100}%` }]}
              />
            ))}
            <View style={[c.timelinePlayhead, { left: `${project.duration ? playhead / project.duration * 100 : 0}%` }]} />
          </View>

          {selected && (
            <>
              <Text style={c.label}>Motion Presets · One-Click Animation</Text>
              <View style={c.controlRow}>
                <Pressable style={c.chip} onPress={() => applyMotionPreset('fade')}><Text style={c.chipText}>Fade</Text></Pressable>
                <Pressable style={c.chip} onPress={() => applyMotionPreset('slide')}><Text style={c.chipText}>Slide</Text></Pressable>
                <Pressable style={c.chip} onPress={() => applyMotionPreset('zoom')}><Text style={c.chipText}>Zoom</Text></Pressable>
                <Pressable style={c.chip} onPress={() => applyMotionPreset('spin')}><Text style={c.chipText}>Spin</Text></Pressable>
              </View>
            </>
          )}

          <Text style={c.label}>Camera Movement</Text>
          <View style={c.controlRow}>
            <Pressable style={c.chip} onPress={() => applyCameraPreset('push')}><Text style={c.chipText}>Push In</Text></Pressable>
            <Pressable style={c.chip} onPress={() => applyCameraPreset('pan-right')}><Text style={c.chipText}>Pan Right</Text></Pressable>
            <Pressable style={c.chip} onPress={() => applyCameraPreset('pan-left')}><Text style={c.chipText}>Pan Left</Text></Pressable>
            <Pressable style={c.chip} onPress={captureCameraKeyframe}><Text style={c.chipText}>إطار كاميرا</Text></Pressable>
          </View>
          {project.cameraKeyframes.length > 0 && (
            <Text style={c.hint}>{project.cameraKeyframes.length} إطار كاميرا · التكبير الحالي {Math.round(camera.scale * 100)}٪</Text>
          )}

          {selected ? (
            <>
              <Text style={c.label}>مفاتيح الحركة للطبقة المحددة</Text>
              <View style={c.controlRow}>
                <Pressable style={c.chip} onPress={captureKeyframe}>
                  <Text style={c.chipText}>＋ إضافة إطار عند {playhead.toFixed(1)}s</Text>
                </Pressable>
              </View>
              {selected.keyframes.length === 0 ? (
                <Text style={c.hint}>حرك الطبقة أو غير حجمها ودورانها، ثم أضف أول إطار حركة.</Text>
              ) : selected.keyframes
                .slice()
                .sort((a, b) => a.time - b.time)
                .map(frame => (
                  <View key={frame.id} style={c.keyframeRow}>
                    <Pressable style={c.keyframeTime} onPress={() => { setPlaying(false); setPlayhead(frame.time); }}>
                      <Text style={c.keyframeText}>{frame.time.toFixed(1)}s</Text>
                    </Pressable>
                    <Text style={c.hint}>{Math.round(frame.x)}٪، {Math.round(frame.y)}٪، تدوير {Math.round(frame.rotation)}°</Text>
                    <Pressable onPress={() => removeKeyframe(frame.id)}><Text style={c.deleteText}>حذف</Text></Pressable>
                  </View>
                ))}
            </>
          ) : <Text style={c.hint}>حدد طبقة من لوحة الكولاج لتتمكن من إضافة Keyframes لها.</Text>}

          <Text style={c.hint}>الحركة الحالية تدعم الموقع والحجم والدوران والشفافية باستخدام استيفاء ناعم محفوظ مع المشروع. تصديرها MP4 لم يُنفذ بعد.</Text>
        </View>
      )}

      {tab === 'timeline' && (
        <View style={c.panel}>
          <View style={c.controlRow}>
            <Pressable style={[c.chip, c.chipOn]} onPress={() => {
              if (playhead >= project.duration) setPlayhead(0);
              setPlaying(current => !current);
            }}>
              <Text style={c.chipText}>{playing ? 'إيقاف المؤقت' : 'تشغيل'}</Text>
            </Pressable>
            <Pressable style={c.chip} onPress={() => setPlayhead(Math.max(0, playhead - 0.5))}>
              <Text style={c.chipText}>−0.5s</Text>
            </Pressable>
            <Pressable style={c.chip} onPress={() => setPlayhead(Math.min(project.duration, playhead + 0.5))}>
              <Text style={c.chipText}>+0.5s</Text>
            </Pressable>
          </View>
          <Text style={c.label}>رأس التشغيل {playhead.toFixed(1)} ثانية</Text>
          <View style={c.timeline}>
            <View style={[c.timelinePlayhead, { left: `${project.duration ? playhead / project.duration * 100 : 0}%` }]} />
          </View>

          {[0, 1, 2].map(track => (
            <View key={track} style={c.trackRow}>
              <Text style={c.trackLabel}>{track === 0 ? 'صور' : track === 1 ? 'نص' : 'صوت'}</Text>
              <View style={c.trackContent}>
                {project.clips.filter(clip => clip.track === track).map(clip => (
                  <Pressable
                    key={clip.id}
                    onPress={() => setSelectedClipId(clip.id)}
                    style={[
                      c.timelineClip,
                      selectedClipId === clip.id && c.timelineClipSelected,
                      {
                        left: `${project.duration ? clip.start / project.duration * 100 : 0}%`,
                        width: `${project.duration ? Math.max(8, clip.duration / project.duration * 100) : 8}%`,
                      },
                    ]}
                  >
                    <Text numberOfLines={1} style={c.timelineClipText}>{clip.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}

          {selectedClipId ? (
            <View style={c.controlRow}>
              <Pressable style={c.chip} onPress={() => trimSelectedClip('start')}><Text style={c.chipText}>قص البداية</Text></Pressable>
              <Pressable style={c.chip} onPress={() => trimSelectedClip('end')}><Text style={c.chipText}>قص النهاية</Text></Pressable>
              <Pressable style={c.chip} onPress={splitSelectedClip}><Text style={c.chipText}>تقسيم عند الرأس</Text></Pressable>
              <Pressable style={c.chip} onPress={() => {
                setProject({ ...project, clips: project.clips.filter(clip => clip.id !== selectedClipId) });
                setSelectedClipId(null);
              }}><Text style={c.deleteText}>حذف المقطع</Text></Pressable>
            </View>
          ) : <Text style={c.hint}>اختر مقطعًا من المسار لتطبيق القص والتقسيم والحذف.</Text>}
          {project.clips.length === 0 && <Text style={c.hint}>استورد صورًا أو أضف نصًا لظهر المقاطع هنا.</Text>}
        </View>
      )}

      <View style={c.notice}>
        <Text style={c.noticeTitle}>حالة الميزات</Text>
        <Text style={c.noticeText}>تعمل Smart Layout وStyle Generator وMotion Presets وCamera وLayer Parenting وKeyframes في المعاينة مع الحفظ المحلي. Auto Cutout يعتمد على نموذج segmentation غير متاح حاليًا؛ تحرير المسارات وتصدير MP4 لم يُنفذا بعد.</Text>
      </View>
    </ScrollView>
  );
}

const c = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#080B12' },
  content: { padding: 18, paddingTop: 44, paddingBottom: 48, gap: 14, direction: 'rtl' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#080B12' },
  loadingText: { color: '#A9B1C3' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backButton: { backgroundColor: '#171D2B', borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9 },
  backText: { color: '#C8B9FF', fontSize: 11, fontWeight: '700' },
  headerInfo: { flex: 1, marginHorizontal: 10 },
  brand: { color: '#F4F5FA', fontSize: 17, fontWeight: '900', letterSpacing: 1, writingDirection: 'ltr' },
  accent: { color: '#A58CFF' },
  projectName: { color: '#8993A8', fontSize: 10, marginTop: 3 },
  headerActions: { alignItems: 'flex-end', gap: 5 },
  exportButton: { backgroundColor: '#7658F5', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  exportText: { color: '#FFF', fontSize: 10, fontWeight: '900' },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  savedDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: '#52C994' },
  savedText: { color: '#8E9AAF', fontSize: 9 },
  presets: { gap: 8 },
  preset: { width: 82, padding: 6, backgroundColor: '#151B29', borderRadius: 11, borderWidth: 1, borderColor: '#30384A', gap: 5 },
  presetActive: { borderColor: '#9B83FF' },
  swatch: { height: 37, borderRadius: 7 },
  presetName: { color: '#DCE0EA', fontSize: 10, fontWeight: '700', textAlign: 'center' },
  canvasHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { color: '#F1F3F9', fontSize: 14, fontWeight: '800' },
  hint: { color: '#8791A6', fontSize: 10, lineHeight: 16 },
  canvas: { alignSelf: 'center', borderRadius: 10, overflow: 'hidden', position: 'relative' },
  canvasEmpty: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyIcon: { fontSize: 30, color: '#777' },
  emptyText: { color: '#777', fontSize: 11 },
  imageLayer: { borderWidth: 2, borderColor: '#F4EBDD', backgroundColor: '#D8D0C3', elevation: 5 },
  image: { width: '100%', height: '100%', resizeMode: 'cover' },
  videoLayer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#263447' },
  videoLayerText: { color: '#DCE0EA', fontSize: 12, fontWeight: '800' },
  paperLayer: { backgroundColor: '#F5EBD8', padding: 5, elevation: 3 },
  paperInner: { flex: 1, borderWidth: 1, borderColor: '#D4C4A8', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  paperText: { color: '#786B59', fontSize: 10 },
  textLayer: { padding: 4, backgroundColor: 'rgba(255,255,255,.82)' },
  canvasText: { color: '#20212A', fontWeight: '900', fontSize: 17, textAlign: 'right', writingDirection: 'rtl' },
  pinLayer: { alignItems: 'center', justifyContent: 'center' },
  pin: { width: 11, height: 11, borderRadius: 7, backgroundColor: '#C94B48', borderWidth: 2, borderColor: '#F2D7C8' },
  lineLayer: { justifyContent: 'center' },
  string: { height: 2, backgroundColor: '#B63E38' },
  selectedLayer: { borderWidth: 2, borderColor: '#9B83FF' },
  tabs: { flexDirection: 'row', backgroundColor: '#151B29', padding: 4, borderRadius: 12 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 9 },
  tabActive: { backgroundColor: '#302650' },
  tabText: { color: '#8993A8', fontSize: 11, fontWeight: '800' },
  tabTextActive: { color: '#C7B9FF' },
  panel: { backgroundColor: '#121826', borderWidth: 1, borderColor: '#2B3448', borderRadius: 14, padding: 12, gap: 11 },
  addGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  addButton: { width: '18%', minWidth: 54, flexGrow: 1, alignItems: 'center', paddingVertical: 11, backgroundColor: '#1C2434', borderRadius: 10, gap: 5 },
  addIcon: { color: '#BCAEFF', fontSize: 20, fontWeight: '800' },
  addLabel: { color: '#DCE0EA', fontSize: 10 },
  input: { backgroundColor: '#0B101A', color: '#FFF', borderWidth: 1, borderColor: '#30394D', borderRadius: 9, padding: 10, textAlign: 'right' },
  label: { color: '#DDE2EF', fontSize: 11, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 9, borderWidth: 1, borderColor: '#424D63', backgroundColor: '#1A2232' },
  chipOn: { borderColor: '#9B83FF', backgroundColor: '#302650' },
  chipText: { color: '#E2E5EF', fontSize: 10, fontWeight: '700' },
  color: { width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
  controlRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  opacityValue: { color: '#DDE2EF', fontSize: 11, minWidth: 38, textAlign: 'center' },
  timeline: { height: 34, borderRadius: 8, backgroundColor: '#1A2232', borderWidth: 1, borderColor: '#424D63', position: 'relative', marginVertical: 4 },
  timelineMarker: { position: 'absolute', top: 0, bottom: 0, width: 8, marginLeft: -4, borderLeftWidth: 1, borderLeftColor: '#69738A' },
  timelinePlayhead: { position: 'absolute', top: -4, bottom: -4, width: 3, marginLeft: -1.5, backgroundColor: '#A58CFF', borderRadius: 2 },
  keyframeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#252D40' },
  keyframeTime: { paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8, backgroundColor: '#302650' },
  keyframeText: { color: '#C7B9FF', fontSize: 10, fontWeight: '800' },
  trackRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7 },
  trackLabel: { width: 38, color: '#8791A6', fontSize: 9, textAlign: 'center' },
  trackContent: { flex: 1, height: 38, position: 'relative', backgroundColor: '#0B101A', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: '#252D40' },
  timelineClip: { position: 'absolute', top: 4, bottom: 4, minWidth: 34, backgroundColor: '#302650', borderRadius: 6, borderWidth: 1, borderColor: '#6D5BA9', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  timelineClipSelected: { borderColor: '#C7B9FF', backgroundColor: '#4A3D75' },
  timelineClipText: { color: '#E5E8F1', fontSize: 8, textAlign: 'center' },
  layerRow: { padding: 10, backgroundColor: '#1A2232', borderRadius: 9, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  layerSelected: { borderWidth: 1, borderColor: '#9B83FF' },
  layerName: { color: '#E5E8F1', fontSize: 11, fontWeight: '700', flex: 1 },
  layerState: { color: '#8993A8', fontSize: 9 },
  deleteText: { color: '#FF9292', fontSize: 10, fontWeight: '700' },
  notice: { padding: 12, backgroundColor: '#171D2B', borderRadius: 12, gap: 6 },
  noticeTitle: { color: '#E5E8F1', fontWeight: '800', fontSize: 11 },
  noticeText: { color: '#A9B1C3', fontSize: 10, lineHeight: 17 },
});
