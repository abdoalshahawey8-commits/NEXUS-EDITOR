import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { exportCollage } from 'nexus-renderer';
import { getProject, Project } from '../lib/projects';

export default function ExportScreen() {
  const router = useRouter();
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [resolution, setResolution] = useState<'720' | '1080'>('1080');
  const [fps, setFps] = useState<30 | 60>(30);
  const [progress, setProgress] = useState(0);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    void getProject(projectId).then(found => setProject(found ?? null));
  }, [projectId]);

  async function startExport() {
    if (!project || exporting) return;
    setExporting(true);
    setProgress(8);
    try {
      const isVertical = project.ratio === '9:16';
      const width = resolution === '1080'
        ? (isVertical ? 1080 : 1920)
        : (isVertical ? 720 : 1280);
      const height = isVertical ? (resolution === '1080' ? 1920 : 1280) : (resolution === '1080' ? 1080 : 720);
      setProgress(18);
      const result = await exportCollage({
        outputName: project.title,
        width,
        height: isVertical ? (resolution === '1080' ? 1920 : 1280) : (resolution === '1080' ? 1080 : 720),
        fps,
        duration: project.duration,
        audioUri: project.clips.find(clip => clip.kind === 'audio')?.uri,
        background: project.background,
        cameraKeyframes: project.cameraKeyframes,
        layers: project.layers.map(layer => ({
          id: layer.id,
          kind: layer.kind,
          uri: layer.uri,
          text: layer.text,
          x: layer.x,
          y: layer.y,
          w: layer.w,
          h: layer.h,
          rotation: layer.rotation,
          opacity: layer.opacity,
          z: layer.z,
          visible: layer.visible,
          locked: layer.locked,
          keyframes: layer.keyframes,
        })),
      });
      setProgress(100);
      Alert.alert(
        'تم التصدير',
        `تم إنشاء MP4 بحجم ${result.width}×${result.height} في مجلد Movies/Nexus Editor.`,
      );
    } catch (error) {
      Alert.alert('تعذر التصدير', error instanceof Error ? error.message : 'حدث خطأ أثناء إنشاء الفيديو.');
    } finally {
      setExporting(false);
    }
  }

  if (!project) {
    return <View style={s.loading}><Text style={s.loadingText}>جارٍ فتح إعدادات التصدير…</Text></View>;
  }

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content}>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} style={s.back}><Text style={s.backText}>رجوع</Text></Pressable>
        <View>
          <Text style={s.title}>تصدير الفيديو</Text>
          <Text style={s.subtitle}>{project.title}</Text>
        </View>
      </View>

      <View style={s.panel}>
        <Text style={s.label}>الدقة</Text>
        <View style={s.options}>
          {(['720', '1080'] as const).map(value => (
            <Pressable key={value} onPress={() => setResolution(value)} style={[s.option, resolution === value && s.optionOn]}>
              <Text style={[s.optionText, resolution === value && s.optionTextOn]}>{value}p</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.label}>معدل الإطارات</Text>
        <View style={s.options}>
          {([30, 60] as const).map(value => (
            <Pressable key={value} onPress={() => setFps(value)} style={[s.option, fps === value && s.optionOn]}>
              <Text style={[s.optionText, fps === value && s.optionTextOn]}>{value} FPS</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.label}>المدة</Text>
        <Text style={s.value}>{project.duration} ثوانٍ</Text>
        <Text style={s.label}>المحتوى</Text>
        <Text style={s.value}>{project.layers.length} طبقة · كولاج وصور ونصوص وحركة محفوظة</Text>
      </View>

      {exporting && (
        <View style={s.progressPanel}>
          <Text style={s.progressText}>جارٍ إنشاء MP4… {progress}%</Text>
          <View style={s.progressTrack}><View style={[s.progressFill, { width: `${progress}%` }]} /></View>
        </View>
      )}

      <View style={s.notice}>
        <Text style={s.noticeTitle}>حدود الإصدار الحالي</Text>
        <Text style={s.noticeText}>يُصدر المحرك الكولاج والصور والنصوص والمفاتيح والكاميرا وأول مسار صوتي. طبقات الفيديو تُقرأ كإطارات ومنتج التزامن ما زال قيد الاختبار.</Text>
      </View>

      <Pressable disabled={exporting} onPress={() => void startExport()} style={[s.export, exporting && s.disabled]}>
        <Text style={s.exportText}>{exporting ? 'جارٍ التصدير…' : 'تصدير MP4'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#080B12' },
  content: { padding: 18, paddingTop: 46, paddingBottom: 44, gap: 16, direction: 'rtl' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#080B12' },
  loadingText: { color: '#A9B1C3' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { backgroundColor: '#171D2B', borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9 },
  backText: { color: '#C8B9FF', fontSize: 11, fontWeight: '700' },
  title: { color: '#F1F3F9', fontSize: 19, fontWeight: '900' },
  subtitle: { color: '#8790A5', fontSize: 11, marginTop: 3 },
  panel: { backgroundColor: '#121826', borderWidth: 1, borderColor: '#2B3448', borderRadius: 15, padding: 14, gap: 12 },
  label: { color: '#DDE2EF', fontSize: 12, fontWeight: '700' },
  value: { color: '#A9B1C3', fontSize: 11 },
  options: { flexDirection: 'row', gap: 9 },
  option: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 10, backgroundColor: '#1A2232', borderWidth: 1, borderColor: '#424D63' },
  optionOn: { borderColor: '#9B83FF', backgroundColor: '#302650' },
  optionText: { color: '#C5CBD8', fontWeight: '800', fontSize: 12 },
  optionTextOn: { color: '#C7B9FF' },
  progressPanel: { backgroundColor: '#171D2B', borderRadius: 12, padding: 12, gap: 9 },
  progressText: { color: '#C5CBD8', fontSize: 11 },
  progressTrack: { height: 7, backgroundColor: '#303951', borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#7658F5' },
  notice: { backgroundColor: '#171D2B', borderRadius: 13, padding: 13, gap: 6 },
  noticeTitle: { color: '#E5E8F1', fontSize: 11, fontWeight: '800' },
  noticeText: { color: '#A9B1C3', fontSize: 10, lineHeight: 17 },
  export: { backgroundColor: '#7658F5', borderRadius: 12, padding: 15, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  exportText: { color: '#FFF', fontSize: 14, fontWeight: '900' },
});
