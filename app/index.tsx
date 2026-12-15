import React, { useCallback, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { CollageLayer, createProject, deleteProject, duplicateProject, loadProjects, Project, renameProject } from '../lib/projects';

const dateLabel = (value: string) => new Date(value).toLocaleDateString('ar-EG', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export default function Home() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [renameTarget, setRenameTarget] = useState<Project | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setProjects(await loadProjects());
    } catch {
      Alert.alert('تعذر فتح المشاريع', 'حدث خطأ أثناء قراءة المشاريع المحفوظة على الجهاز.');
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));

  async function createNew() {
    if (busy) return;
    setBusy(true);
    try {
      const project = await createProject();
      router.push({ pathname: '/collage', params: { projectId: project.id } });
    } catch {
      Alert.alert('تعذر إنشاء المشروع', 'لم نتمكن من حفظ المشروع على هذا الجهاز.');
    } finally {
      setBusy(false);
    }
  }

  async function duplicate(item: Project) {
    try {
      const copy = await duplicateProject(item);
      setProjects(current => [copy, ...current]);
    } catch {
      Alert.alert('تعذر نسخ المشروع', 'لم نتمكن من إنشاء نسخة من المشروع.');
    }
  }

  function confirmDelete(item: Project) {
    Alert.alert('حذف المشروع؟', `سيتم حذف «${item.title}» من قائمة المشاريع.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteProject(item.id);
            setProjects(current => current.filter(project => project.id !== item.id));
          } catch {
            Alert.alert('تعذر الحذف', 'حدث خطأ أثناء حذف المشروع.');
          }
        },
      },
    ]);
  }

  async function saveRename() {
    if (!renameTarget || !renameValue.trim()) return;
    try {
      await renameProject(renameTarget.id, renameValue.trim());
      setProjects(await loadProjects());
      setRenameTarget(null);
    } catch {
      Alert.alert('تعذر تغيير الاسم', 'لم نتمكن من حفظ اسم المشروع.');
    }
  }

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content}>
      <View style={s.header}>
        <View>
          <Text style={s.brand}>NEXUS <Text style={s.accent}>EDITOR</Text></Text>
          <Text style={s.sub}>مساحة قصصك المرئية</Text>
        </View>
        <View style={s.badge}><View style={s.dot} /><Text style={s.badgeText}>نسخة تجريبية</Text></View>
      </View>

      <View style={s.hero}>
        <Text style={s.heroEyebrow}>استوديو إبداعي عربي</Text>
        <Text style={s.heroTitle}>حوّل فكرتك إلى{'\n'}حكاية مرئية.</Text>
        <Text style={s.heroCopy}>ابدأ بتكوين لوحة كولاج متعددة الطبقات. مشاريعك محفوظة محلياً على جهازك.</Text>
        <Pressable onPress={createNew} disabled={busy} style={({ pressed }) => [s.createButton, pressed && s.pressed]}>
          <Text style={s.createText}>{busy ? 'جارٍ الإنشاء…' : '＋  إنشاء مشروع كولاج'}</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/video-preview')} style={s.videoButton}>
          <Text style={s.videoButtonText}>▶  معاينة فيديو</Text>
        </Pressable>
        <View style={s.quickLinks}>
          <Pressable onPress={() => router.push('/templates')} style={s.quickLink}><Text style={s.quickLinkText}>▧ القوالب</Text></Pressable>
          <Pressable onPress={() => router.push('/assets')} style={s.quickLink}><Text style={s.quickLinkText}>✂ الأصول</Text></Pressable>
        </View>
      </View>

      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>مشاريعك</Text>
        <Text style={s.counter}>{projects.length} مشروع</Text>
      </View>

      {projects.length === 0 ? (
        <View style={s.empty}>
          <Text style={s.emptyMark}>▧</Text>
          <Text style={s.emptyTitle}>لسه مفيش مشاريع</Text>
          <Text style={s.emptyCopy}>أنشئ مشروعك الأول، وأضف الصور والنصوص ورتّب الطبقات بحرية.</Text>
        </View>
      ) : projects.map(project => (
        <View key={project.id} style={s.projectCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`فتح ${project.title}`}
            onPress={() => router.push({ pathname: '/collage', params: { projectId: project.id } })}
            style={s.projectOpen}
          >
            <View style={[s.thumb, { backgroundColor: project.background }]}>
              {project.layers.find(layer => layer.kind === 'image' && layer.uri)?.uri
                ? <Image source={{ uri: project.layers.find(layer => layer.kind === 'image' && layer.uri)?.uri }} style={s.thumbImage} />
                : null}
              {project.layers.slice(0, 3).map((layer: CollageLayer, index) => (
                <View
                  key={layer.id}
                  style={[
                    s.thumbLayer,
                    { left: `${18 + index * 19}%`, top: `${25 + (index % 2) * 18}%`, transform: [{ rotate: `${layer.rotation}deg` }] },
                  ]}
                >
                  {layer.kind === 'text' ? <Text style={s.thumbText}>T</Text> : null}
                </View>
              ))}
            </View>
            <View style={s.projectInfo}>
              <Text numberOfLines={1} style={s.projectTitle}>{project.title}</Text>
              <Text style={s.projectMeta}>{project.layers.length} طبقة · آخر تعديل {dateLabel(project.updatedAt)}</Text>
            </View>
            <Text style={s.chevron}>‹</Text>
          </Pressable>
          <View style={s.projectActions}>
            <Pressable onPress={() => { setRenameTarget(project); setRenameValue(project.title); }} style={s.action}>
              <Text style={s.actionText}>إعادة تسمية</Text>
            </Pressable>
            <Pressable onPress={() => void duplicate(project)} style={s.action}>
              <Text style={s.actionText}>نسخ</Text>
            </Pressable>
            <Pressable onPress={() => confirmDelete(project)} style={s.action}>
              <Text style={s.deleteText}>حذف</Text>
            </Pressable>
          </View>
        </View>
      ))}

      <View style={s.statusCard}>
        <Text style={s.statusTitle}>المرحلة الحالية · أساسيات الكولاج</Text>
        <Text style={s.statusCopy}>استيراد الصور، تحريك الطبقات، تغيير حجمها وتدويرها، وحفظ المشاريع محلياً. تحرير الفيديو والتصدير MP4 غير متاحين بعد.</Text>
      </View>
      <Text style={s.footer}>NEXUS EDITOR · 0.3.0</Text>

      <Modal visible={!!renameTarget} transparent animationType="fade" onRequestClose={() => setRenameTarget(null)}>
        <View style={s.modalShade}>
          <View style={s.modal}>
            <Text style={s.modalTitle}>إعادة تسمية المشروع</Text>
            <TextInput
              value={renameValue}
              onChangeText={setRenameValue}
              autoFocus
              selectTextOnFocus
              placeholder="اسم المشروع"
              placeholderTextColor="#7F899C"
              style={s.input}
            />
            <View style={s.modalActions}>
              <Pressable style={s.cancelButton} onPress={() => setRenameTarget(null)}><Text style={s.cancelText}>إلغاء</Text></Pressable>
              <Pressable style={s.saveButton} onPress={() => void saveRename()}><Text style={s.saveText}>حفظ الاسم</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#080B12' },
  content: { padding: 18, paddingTop: 48, paddingBottom: 42, gap: 18, direction: 'rtl' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { color: '#F4F5FA', fontSize: 23, fontWeight: '900', letterSpacing: 1.4, writingDirection: 'ltr' },
  accent: { color: '#9A83FF' },
  sub: { color: '#8790A5', fontSize: 12, marginTop: 4 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#171D2B', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 20 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#F2B95D' },
  badgeText: { color: '#B9C0D0', fontSize: 11 },
  hero: { marginTop: 8, padding: 20, borderRadius: 20, backgroundColor: '#151327', borderWidth: 1, borderColor: '#30284B', overflow: 'hidden' },
  heroEyebrow: { color: '#B8A9FF', fontSize: 12, fontWeight: '800' },
  heroTitle: { color: '#F5F3FC', fontSize: 29, lineHeight: 39, fontWeight: '900', marginTop: 9 },
  heroCopy: { color: '#A9B1C3', fontSize: 13, lineHeight: 21, marginTop: 8 },
  createButton: { backgroundColor: '#7658F5', padding: 14, borderRadius: 12, alignItems: 'center', marginTop: 18 },
  createText: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  videoButton: { alignItems: 'center', padding: 12, borderRadius: 11, marginTop: 9, backgroundColor: '#1C1B2A', borderWidth: 1, borderColor: '#3A3458' },
  videoButtonText: { color: '#C8B9FF', fontWeight: '700', fontSize: 12 },
  quickLinks: { flexDirection: 'row', gap: 9, marginTop: 9 },
  quickLink: { flex: 1, alignItems: 'center', padding: 11, borderRadius: 11, backgroundColor: '#171D2B', borderWidth: 1, borderColor: '#303951' },
  quickLinkText: { color: '#D5D9E5', fontSize: 11, fontWeight: '700' },
  pressed: { opacity: 0.75 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 5 },
  sectionTitle: { color: '#F1F3F9', fontWeight: '800', fontSize: 16 },
  counter: { color: '#8790A5', fontSize: 12 },
  empty: { minHeight: 160, borderWidth: 1, borderStyle: 'dashed', borderColor: '#303951', borderRadius: 16, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 8 },
  emptyMark: { color: '#9A83FF', fontSize: 28 },
  emptyTitle: { color: '#E8EAF2', fontWeight: '800', fontSize: 14 },
  emptyCopy: { color: '#8790A5', fontSize: 12, textAlign: 'center', lineHeight: 19 },
  projectCard: { backgroundColor: '#111827', borderRadius: 15, borderWidth: 1, borderColor: '#283044', overflow: 'hidden' },
  projectOpen: { flexDirection: 'row', alignItems: 'center', padding: 11, gap: 12 },
  thumb: { width: 67, height: 56, borderRadius: 9, overflow: 'hidden', position: 'relative' },
  thumbImage: { ...StyleSheet.absoluteFillObject, resizeMode: 'cover' },
  thumbLayer: { position: 'absolute', width: 24, height: 27, backgroundColor: '#F7F1E5', borderColor: '#D5C9B4', borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  thumbText: { color: '#433A4E', fontSize: 10, fontWeight: '900' },
  projectInfo: { flex: 1, gap: 5 },
  projectTitle: { color: '#E7EAF2', fontWeight: '800', fontSize: 13 },
  projectMeta: { color: '#818BA1', fontSize: 10 },
  chevron: { color: '#A9B1C3', fontSize: 24 },
  projectActions: { flexDirection: 'row', gap: 8, paddingHorizontal: 11, paddingBottom: 10 },
  action: { paddingHorizontal: 10, paddingVertical: 7, backgroundColor: '#1A2232', borderRadius: 8 },
  actionText: { color: '#C5CBD8', fontSize: 10, fontWeight: '700' },
  deleteText: { color: '#FF9292', fontSize: 10, fontWeight: '700' },
  statusCard: { padding: 14, backgroundColor: '#171D2B', borderRadius: 14, gap: 7 },
  statusTitle: { color: '#E5E8F1', fontWeight: '800', fontSize: 12 },
  statusCopy: { color: '#A9B1C3', fontSize: 11, lineHeight: 18 },
  footer: { textAlign: 'center', color: '#505A70', fontSize: 10, letterSpacing: 1.5, marginTop: 2 },
  modalShade: { flex: 1, backgroundColor: 'rgba(0,0,0,.7)', justifyContent: 'center', padding: 24 },
  modal: { backgroundColor: '#151B29', borderRadius: 17, padding: 17, gap: 14, borderWidth: 1, borderColor: '#303951' },
  modalTitle: { color: '#F1F3F9', fontSize: 16, fontWeight: '800' },
  input: { backgroundColor: '#0B101A', color: '#FFF', borderWidth: 1, borderColor: '#30394D', borderRadius: 10, padding: 12, textAlign: 'right' },
  modalActions: { flexDirection: 'row', gap: 10 },
  cancelButton: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: '#242C3D', alignItems: 'center' },
  cancelText: { color: '#D5D9E5', fontWeight: '700' },
  saveButton: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: '#7658F5', alignItems: 'center' },
  saveText: { color: '#FFF', fontWeight: '800' },
});
