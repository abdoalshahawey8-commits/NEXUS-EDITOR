import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { createProject } from '../lib/projects';

const templates = [
  { id: 'scrapbook', name: 'Animated Scrapbook', ar: 'سكراب بوك متحرك', color: '#E9DFC9' },
  { id: 'vintage', name: 'Vintage Magazine', ar: 'مجلة قديمة', color: '#D8C7A8' },
  { id: 'documentary', name: 'Documentary Collage', ar: 'كولاج وثائقي', color: '#263447' },
  { id: 'board', name: 'Investigation Board', ar: 'لوحة تحقيق', color: '#6F5947' },
  { id: 'film', name: 'Film Strip Story', ar: 'قصة شريط سينمائي', color: '#17191F' },
  { id: 'paper', name: 'Paper Cutout', ar: 'قصاصات ورقية', color: '#E7EAF0' },
  { id: 'journal', name: 'Photo Journal', ar: 'يوميات صور', color: '#F2F0EB' },
  { id: 'newspaper', name: 'Newspaper Composition', ar: 'تكوين صحفي', color: '#D8D2C4' },
];

export default function Templates() {
  const router = useRouter();

  async function createFromTemplate(templateId: string) {
    const project = await createProject(`مشروع ${templates.find(item => item.id === templateId)?.ar ?? 'قالب'}`);
    router.push({ pathname: '/collage', params: { projectId: project.id, template: templateId } });
  }

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content}>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} style={s.back}><Text style={s.backText}>رجوع</Text></Pressable>
        <View>
          <Text style={s.title}>قوالب قصصية</Text>
          <Text style={s.subtitle}>نقاط بداية قابلة للتعديل بالكامل</Text>
        </View>
      </View>
      <View style={s.grid}>
        {templates.map(template => (
          <Pressable key={template.id} onPress={() => void createFromTemplate(template.id)} style={s.template}>
            <View style={[s.preview, { backgroundColor: template.color }]}>
              <View style={s.previewPhoto} />
              <View style={s.previewPaper} />
              <Text style={s.previewMark}>N</Text>
            </View>
            <Text style={s.templateName}>{template.ar}</Text>
            <Text style={s.templateEnglish}>{template.name}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#080B12' },
  content: { padding: 18, paddingTop: 46, paddingBottom: 44, gap: 16, direction: 'rtl' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { backgroundColor: '#171D2B', borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9 },
  backText: { color: '#C8B9FF', fontSize: 11, fontWeight: '700' },
  title: { color: '#F1F3F9', fontSize: 19, fontWeight: '900' },
  subtitle: { color: '#8790A5', fontSize: 11, marginTop: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  template: { width: '47%', minWidth: 145, flexGrow: 1, backgroundColor: '#111827', borderWidth: 1, borderColor: '#283044', borderRadius: 14, padding: 9, gap: 6 },
  preview: { height: 105, borderRadius: 9, position: 'relative', overflow: 'hidden' },
  previewPhoto: { position: 'absolute', left: '12%', top: '18%', width: '38%', height: '58%', backgroundColor: '#7887A3', transform: [{ rotate: '-5deg' }] },
  previewPaper: { position: 'absolute', right: '10%', bottom: '12%', width: '42%', height: '28%', backgroundColor: '#F7F1E5', transform: [{ rotate: '7deg' }] },
  previewMark: { position: 'absolute', right: 8, top: 6, color: '#4A4055', fontSize: 12, fontWeight: '900' },
  templateName: { color: '#E5E8F1', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  templateEnglish: { color: '#8790A5', fontSize: 9, textAlign: 'center' },
});
