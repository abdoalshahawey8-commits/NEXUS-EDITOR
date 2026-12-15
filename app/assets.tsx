import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { createProject } from '../lib/projects';

const assets = [
  { id: 'paper', icon: '▤', name: 'ورقة ممزقة', category: 'ورق' },
  { id: 'tape', icon: '▰', name: 'شريط لاصق', category: 'ورق' },
  { id: 'frame', icon: '▧', name: 'إطار صورة', category: 'إطارات' },
  { id: 'film', icon: '▥', name: 'شريط سينمائي', category: 'إطارات' },
  { id: 'pin', icon: '●', name: 'دبوس أحمر', category: 'ملصقات' },
  { id: 'sticker-star', icon: '★', name: 'نجمة', category: 'ملصقات' },
  { id: 'sticker-heart', icon: '♥', name: 'قلب', category: 'ملصقات' },
  { id: 'text', icon: 'T', name: 'عنوان تحريري', category: 'نصوص' },
  { id: 'line', icon: '/', name: 'خيط وترابط', category: 'دوودل' },
  { id: 'arrow', icon: '↗', name: 'سهم توضيحي', category: 'دوودل' },
  { id: 'shape-circle', icon: '●', name: 'دائرة', category: 'أشكال' },
  { id: 'shape-square', icon: '■', name: 'مربع', category: 'أشكال' },
];

export default function AssetLibrary() {
  const router = useRouter();

  async function useAsset(assetId: string) {
    const project = await createProject('مشروع مكتبة العناصر');
    const normalized = assetId.startsWith('shape') ? 'paper'
      : assetId.startsWith('sticker') ? 'pin'
      : assetId === 'tape' || assetId === 'frame' || assetId === 'film' ? 'paper'
      : assetId === 'arrow' ? 'line'
      : assetId;
    router.push({ pathname: '/collage', params: { projectId: project.id, asset: normalized } });
  }

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content}>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} style={s.back}><Text style={s.backText}>رجوع</Text></Pressable>
        <View>
          <Text style={s.title}>مكتبة الأصول</Text>
          <Text style={s.subtitle}>عناصر قابلة لإعادة الاستخدام</Text>
        </View>
      </View>
      <View style={s.notice}>
        <Text style={s.noticeText}>يحتوي الإصدار الحالي على عناصر vector وورق وأشكال أصلية داخل التطبيق. لا يتطلب الوصول لمكتبة مدفوعة.</Text>
      </View>
      <View style={s.grid}>
        {assets.map(asset => (
          <Pressable key={asset.id} onPress={() => void useAsset(asset.id)} style={s.asset}>
            <View style={s.preview}><Text style={s.icon}>{asset.icon}</Text></View>
            <Text style={s.assetName}>{asset.name}</Text>
            <Text style={s.category}>{asset.category}</Text>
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
  notice: { backgroundColor: '#171D2B', borderRadius: 12, padding: 12 },
  noticeText: { color: '#A9B1C3', fontSize: 11, lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  asset: { width: '31%', minWidth: 92, flexGrow: 1, backgroundColor: '#111827', borderWidth: 1, borderColor: '#283044', borderRadius: 13, padding: 8, gap: 5 },
  preview: { height: 70, backgroundColor: '#E9DFC9', borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  icon: { color: '#3D3548', fontSize: 28, fontWeight: '900' },
  assetName: { color: '#E5E8F1', fontSize: 10, fontWeight: '800', textAlign: 'center' },
  category: { color: '#8790A5', fontSize: 9, textAlign: 'center' },
});
