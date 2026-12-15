import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useRouter } from 'expo-router';

type VideoClip = { uri: string; name: string };

function Preview({ clip }: { clip: VideoClip | null }) {
  const player = useVideoPlayer(clip?.uri ?? null, videoPlayer => {
    videoPlayer.loop = true;
  });
  if (!clip) {
    return (
      <View style={s.emptyPreview}>
        <Text style={s.playIcon}>▶</Text>
        <Text style={s.muted}>اختر فيديو لمعاينته</Text>
      </View>
    );
  }
  return <VideoView player={player} style={s.video} contentFit="contain" nativeControls />;
}

export default function VideoPreview() {
  const router = useRouter();
  const [clips, setClips] = useState<VideoClip[]>([]);
  const [selectedUri, setSelectedUri] = useState<string | null>(null);
  const active = clips.find(clip => clip.uri === selectedUri) ?? null;

  async function importVideos() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'video/*',
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (result.canceled) return;
      const added = result.assets.map(asset => ({ uri: asset.uri, name: asset.name }));
      setClips(current => [...current, ...added]);
      if (added[0]) setSelectedUri(added[0].uri);
    } catch {
      Alert.alert('تعذر الاستيراد', 'لم نتمكن من فتح الملف. حاول اختيار فيديو آخر.');
    }
  }

  function removeVideo(uri: string) {
    const next = clips.filter(clip => clip.uri !== uri);
    setClips(next);
    if (selectedUri === uri) setSelectedUri(next[0]?.uri ?? null);
  }

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content}>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} style={s.back}><Text style={s.backText}>رجوع</Text></Pressable>
        <View style={s.headerText}>
          <Text style={s.brand}>معاينة الفيديو</Text>
          <Text style={s.subtitle}>استيراد وتشغيل محلي فقط</Text>
        </View>
      </View>

      <View style={s.preview}><Preview clip={active} /></View>
      <Text style={s.selectedName} numberOfLines={1}>{active?.name ?? 'لا يوجد فيديو محدد'}</Text>
      <Pressable style={s.importButton} onPress={() => void importVideos()}>
        <Text style={s.importText}>＋  استيراد فيديو</Text>
      </Pressable>

      <View style={s.listHeader}>
        <Text style={s.section}>الفيديوهات</Text>
        <Text style={s.muted}>{clips.length} ملف</Text>
      </View>
      {clips.length === 0 ? (
        <View style={s.listEmpty}><Text style={s.muted}>استورد فيديو لعرضه في هذه القائمة.</Text></View>
      ) : clips.map((clip, index) => (
        <Pressable
          key={`${clip.uri}-${index}`}
          onPress={() => setSelectedUri(clip.uri)}
          style={[s.clip, selectedUri === clip.uri && s.clipActive]}
        >
          <View style={s.clipIcon}><Text style={s.clipIconText}>▶</Text></View>
          <Text style={s.clipName} numberOfLines={1}>{clip.name}</Text>
          <Pressable onPress={() => removeVideo(clip.uri)} style={s.remove}>
            <Text style={s.removeText}>حذف</Text>
          </Pressable>
        </Pressable>
      ))}

      <View style={s.note}>
        <Text style={s.noteTitle}>معاينة فقط</Text>
        <Text style={s.noteText}>القص والدمج وإضافة الفيديو إلى مسارات المشروع وتصدير MP4 غير متاحة بعد.</Text>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#080B12' },
  content: { padding: 18, paddingTop: 46, paddingBottom: 42, gap: 15, direction: 'rtl' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  back: { backgroundColor: '#171D2B', borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9 },
  backText: { color: '#C8B9FF', fontSize: 11, fontWeight: '700' },
  headerText: { gap: 4 },
  brand: { color: '#F1F3F9', fontSize: 18, fontWeight: '900' },
  subtitle: { color: '#8790A5', fontSize: 11 },
  preview: { height: 230, backgroundColor: '#111827', borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#252D40' },
  emptyPreview: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 9 },
  playIcon: { color: '#9A83FF', fontSize: 31 },
  muted: { color: '#818BA1', fontSize: 11 },
  video: { width: '100%', height: '100%' },
  selectedName: { color: '#DDE2EF', fontSize: 12, textAlign: 'center' },
  importButton: { backgroundColor: '#7658F5', padding: 14, borderRadius: 12, alignItems: 'center' },
  importText: { color: '#FFF', fontWeight: '800' },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  section: { color: '#F1F3F9', fontWeight: '800', fontSize: 14 },
  listEmpty: { height: 74, borderWidth: 1, borderStyle: 'dashed', borderColor: '#303951', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  clip: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, backgroundColor: '#111827', borderRadius: 12, borderWidth: 1, borderColor: '#283044' },
  clipActive: { borderColor: '#7C5CFF' },
  clipIcon: { width: 31, height: 31, borderRadius: 8, backgroundColor: '#282144', alignItems: 'center', justifyContent: 'center' },
  clipIconText: { color: '#BBAEFF', fontSize: 11 },
  clipName: { flex: 1, color: '#E7EAF2', fontWeight: '700', fontSize: 11, textAlign: 'right' },
  remove: { padding: 7 },
  removeText: { color: '#FF7B86', fontSize: 10 },
  note: { padding: 13, backgroundColor: '#171D2B', borderRadius: 13, gap: 6 },
  noteTitle: { color: '#E5E8F1', fontWeight: '800', fontSize: 11 },
  noteText: { color: '#A9B1C3', fontSize: 10, lineHeight: 17 },
});
