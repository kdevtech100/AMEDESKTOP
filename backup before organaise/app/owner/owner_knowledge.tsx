import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator, Modal, Pressable, RefreshControl,
    ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchOwnerKnowledge } from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

interface Resource {
  id: number; title: string; type: string; audience: string;
  description?: string; file_url?: string; created_at: string;
}

const TYPE_ICONS: Record<string, string> = {
  Guide:     'book-outline',
  Video:     'play-circle-outline',
  Checklist: 'checkbox-outline',
  Document:  'document-text-outline',
  Link:      'link-outline',
};

const TYPE_COLORS: Record<string, { bg: string; fg: string }> = {
  Guide:     { bg: Colors.blueLight,   fg: Colors.blue   },
  Video:     { bg: Colors.redLight,    fg: Colors.red    },
  Checklist: { bg: Colors.greenLight,  fg: Colors.green  },
  Document:  { bg: Colors.orangeLight, fg: Colors.orange },
  Link:      { bg: Colors.tealLight,   fg: Colors.teal   },
};

const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });

export default function OwnerKnowledge() {
  const [resources,  setResources]  = useState<Resource[]>([]);
  const [types,      setTypes]      = useState<string[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search,     setSearch]     = useState('');
  const [filterType, setFilterType] = useState('');
  const [sortBy,     setSortBy]     = useState<'newest' | 'title' | 'type'>('newest');
  const [selected,   setSelected]   = useState<Resource | null>(null);
  const [pickerModal, setPickerModal] = useState<'type' | 'sort' | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const res = await fetchOwnerKnowledge({ type: filterType || undefined });
      setResources(res.data ?? []);
      setTypes(res.types ?? []);
    } catch { /* silent */ }
    finally { setLoading(false); setRefreshing(false); }
  }, [filterType]);

  useEffect(() => { load(); }, [load]);

  // Client-side search + sort
  const displayed = [...resources]
    .filter(r => {
      if (!search) return true;
      const q = search.toLowerCase();
      return r.title.toLowerCase().includes(q) || (r.description ?? '').toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'type')  return a.type.localeCompare(b.type);
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  const SORT_OPTIONS = [
    { value: 'newest', label: 'Newest First' },
    { value: 'title',  label: 'Title A–Z'    },
    { value: 'type',   label: 'By Type'      },
  ] as const;

  return (
    <AppShell currentRole="owner">
      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.orange} />}>

        {/* Header */}
        <View style={S.header}>
          <View>
            <Text style={S.pageTitle}>Knowledge Base</Text>
            <Text style={S.pageSub}>Guides, checklists, and resources to help you grow</Text>
          </View>
        </View>

        {/* Filter bar */}
        <View style={S.filterBar}>
          {/* Search */}
          <View style={S.searchBox}>
            <Ionicons name="search-outline" size={14} color={Colors.gray} />
            <TextInput style={S.searchInput} value={search} onChangeText={setSearch}
              placeholder="Search resources…" placeholderTextColor={Colors.grayLight} />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={8}><Ionicons name="close-circle" size={14} color={Colors.gray} /></Pressable> : null}
          </View>

          {/* Type filter */}
          <Pressable style={[S.filterBtn, !!filterType && S.filterBtnActive]}
            onPress={() => setPickerModal('type')}>
            <Text style={[S.filterBtnText, !!filterType && { color: Colors.orange }]} numberOfLines={1}>
              {filterType || 'All Types'}
            </Text>
            <Ionicons name="chevron-down" size={12} color={!!filterType ? Colors.orange : Colors.gray} />
          </Pressable>

          {/* Sort */}
          <Pressable style={S.filterBtn} onPress={() => setPickerModal('sort')}>
            <Ionicons name="swap-vertical-outline" size={13} color={Colors.gray} />
            <Text style={S.filterBtnText}>{SORT_OPTIONS.find(s=>s.value===sortBy)?.label ?? 'Sort'}</Text>
          </Pressable>

          {(search || filterType) && (
            <Pressable onPress={() => { setSearch(''); setFilterType(''); }} style={{ flexDirection:'row', alignItems:'center', gap:4, paddingHorizontal:8 }}>
              <Ionicons name="close" size={13} color={Colors.red} />
              <Text style={{ fontSize:12, color:Colors.red, fontWeight:'600' }}>Clear</Text>
            </Pressable>
          )}
        </View>

        {/* Stats */}
        <Text style={S.countText}>{displayed.length} resource{displayed.length !== 1 ? 's' : ''}</Text>

        {/* Table */}
        {loading ? (
          <ActivityIndicator color={Colors.orange} style={{ marginTop: 60 }} size="large" />
        ) : displayed.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="library-outline" size={48} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>{search ? 'No results' : 'No resources published yet'}</Text>
            <Text style={globalStyles.emptyDesc}>{search ? 'Try a different keyword.' : 'Check back soon — your mentor will add guides here.'}</Text>
          </View>
        ) : (
          <View style={S.tableCard}>
            {/* Table header */}
            <View style={S.thead}>
              <Text style={[S.th, { flex: 3 }]}>RESOURCE</Text>
              <Text style={[S.th, { flex: 1 }]}>TYPE</Text>
              <Text style={[S.th, { flex: 1 }]}>ADDED</Text>
              <Text style={[S.th, { width: 60 }]}> </Text>
            </View>
            {displayed.map((r, idx) => {
              const tc = TYPE_COLORS[r.type] ?? { bg: Colors.bg, fg: Colors.gray };
              const ti = TYPE_ICONS[r.type]  ?? 'document-outline';
              return (
                <Pressable key={r.id}
                  style={[S.tr, idx === displayed.length - 1 && { borderBottomWidth: 0 }]}
                  onPress={() => setSelected(r)}>
                  {/* Resource */}
                  <View style={{ flex: 3, paddingRight: 12 }}>
                    <Text style={S.trTitle} numberOfLines={2}>{r.title}</Text>
                    {r.description && <Text style={S.trDesc} numberOfLines={1}>{r.description}</Text>}
                  </View>
                  {/* Type badge */}
                  <View style={{ flex: 1, alignItems: 'flex-start' }}>
                    <View style={[S.typeBadge, { backgroundColor: tc.bg }]}>
                      <Ionicons name={ti as any} size={10} color={tc.fg} />
                      <Text style={[S.typeBadgeText, { color: tc.fg }]}>{r.type}</Text>
                    </View>
                  </View>
                  {/* Date */}
                  <Text style={[S.trMeta, { flex: 1 }]}>{fmtDate(r.created_at)}</Text>
                  {/* Action */}
                  <View style={{ width: 60, alignItems: 'flex-end' }}>
                    <Pressable style={S.openBtn} onPress={() => setSelected(r)}>
                      <Text style={S.openBtnText}>Open</Text>
                      <Ionicons name="arrow-forward" size={11} color={Colors.orange} />
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {/* Type pills (quick filter) */}
        {types.length > 0 && !loading && (
          <View style={{ marginTop: 16 }}>
            <Text style={S.sectionLabel}>Filter by Type</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
              <Pressable style={[S.typePill, !filterType && S.typePillActive]} onPress={() => setFilterType('')}>
                <Text style={[S.typePillText, !filterType && S.typePillTextActive]}>All</Text>
              </Pressable>
              {types.map(t => {
                const tc = TYPE_COLORS[t] ?? { bg: Colors.bg, fg: Colors.gray };
                const active = filterType === t;
                return (
                  <Pressable key={t} style={[S.typePill, active && { backgroundColor: tc.bg, borderColor: tc.fg }]}
                    onPress={() => setFilterType(t === filterType ? '' : t)}>
                    <Ionicons name={(TYPE_ICONS[t] ?? 'document-outline') as any} size={12} color={active ? tc.fg : Colors.gray} />
                    <Text style={[S.typePillText, active && { color: tc.fg, fontWeight: '700' }]}>{t}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ── Resource detail Modal ── */}
      <Modal visible={!!selected} transparent animationType="fade" statusBarTranslucent hardwareAccelerated onRequestClose={() => setSelected(null)}>
        <Pressable style={S.overlay} onPress={() => setSelected(null)}>
          <Pressable style={S.sheet} onPress={() => {}}>
            {selected && (() => {
              const tc = TYPE_COLORS[selected.type] ?? { bg: Colors.bg, fg: Colors.gray };
              const ti = TYPE_ICONS[selected.type]  ?? 'document-outline';
              return (
                <>
                  <View style={S.sheetHeader}>
                    <View style={{ flex: 1, gap: 6 }}>
                      <View style={[S.typeBadge, { backgroundColor: tc.bg, alignSelf: 'flex-start' }]}>
                        <Ionicons name={ti as any} size={11} color={tc.fg} />
                        <Text style={[S.typeBadgeText, { color: tc.fg }]}>{selected.type}</Text>
                      </View>
                      <Text style={S.sheetTitle}>{selected.title}</Text>
                      <Text style={{ fontSize: 11, color: Colors.gray }}>Added {fmtDate(selected.created_at)}</Text>
                    </View>
                    <Pressable onPress={() => setSelected(null)} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
                  </View>
                  <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false}>
                    {selected.description ? (
                      <Text style={{ fontSize: 14, color: Colors.dark, lineHeight: 22 }}>{selected.description}</Text>
                    ) : (
                      <Text style={{ fontSize: 13, color: Colors.gray }}>No description available.</Text>
                    )}
                    {selected.file_url && (
                      <Pressable style={S.fileBtn}
                        onPress={() => { if (typeof window !== 'undefined') window.open(selected.file_url, '_blank'); }}>
                        <Ionicons name="open-outline" size={15} color={Colors.white} />
                        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.white }}>Open Resource</Text>
                      </Pressable>
                    )}
                  </ScrollView>
                  <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: Colors.border }}>
                    <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { width: '100%' }]} onPress={() => setSelected(null)}>
                      <Text style={globalStyles.btnOutlineText}>Close</Text>
                    </Pressable>
                  </View>
                </>
              );
            })()}
          </Pressable>
        </Pressable>
      </Modal>

      {/* ── Filter/Sort Picker Modal ── */}
      <Modal visible={!!pickerModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated onRequestClose={() => setPickerModal(null)}>
        <Pressable style={S.overlay} onPress={() => setPickerModal(null)}>
          <Pressable style={[S.sheet, { maxWidth: 340 }]} onPress={() => {}}>
            <View style={S.sheetHeader}>
              <Text style={S.sheetTitle}>{pickerModal === 'type' ? 'Filter by Type' : 'Sort By'}</Text>
              <Pressable onPress={() => setPickerModal(null)} hitSlop={8}><Ionicons name="close" size={20} color={Colors.gray} /></Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {pickerModal === 'type' && (
                <>
                  <PickerRow label="All Types" active={!filterType} onPress={() => { setFilterType(''); setPickerModal(null); }} />
                  {types.map(t => (
                    <PickerRow key={t} label={t} active={filterType === t} onPress={() => { setFilterType(t); setPickerModal(null); }} />
                  ))}
                </>
              )}
              {pickerModal === 'sort' && SORT_OPTIONS.map(opt => (
                <PickerRow key={opt.value} label={opt.label} active={sortBy === opt.value}
                  onPress={() => { setSortBy(opt.value); setPickerModal(null); }} />
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </AppShell>
  );
}

const PickerRow = ({ label, active, onPress }: any) => (
  <Pressable style={[S.pickerRow, active && { backgroundColor: Colors.orangeLight }]} onPress={onPress}>
    <Text style={[S.pickerText, active && { color: Colors.orange, fontWeight: '700' }]}>{label}</Text>
    {active && <Ionicons name="checkmark-circle" size={16} color={Colors.orange} />}
  </Pressable>
);

const S = StyleSheet.create({
  header:       { marginBottom: 16 },
  pageTitle:    { fontSize: 22, fontWeight: '800', color: Colors.dark },
  pageSub:      { fontSize: 12, color: Colors.gray, marginTop: 2 },
  filterBar:    { flexDirection:'row', gap:8, marginBottom:10, flexWrap:'wrap', alignItems:'center' },
  searchBox:    { flexDirection:'row', alignItems:'center', gap:8, flex:1, maxWidth:280, backgroundColor:Colors.white, borderWidth:1, borderColor:Colors.border, borderRadius:8, paddingHorizontal:10, paddingVertical:7 },
  searchInput:  { flex:1, fontSize:13, color:Colors.dark, outlineStyle:'none' } as any,
  filterBtn:    { flexDirection:'row', alignItems:'center', gap:5, backgroundColor:Colors.white, borderWidth:1, borderColor:Colors.border, borderRadius:8, paddingHorizontal:12, paddingVertical:7 },
  filterBtnActive: { borderColor:Colors.orange, backgroundColor:Colors.orangeLight },
  filterBtnText:   { fontSize:12, color:Colors.gray, fontWeight:'500' },
  countText:    { fontSize:12, color:Colors.gray, marginBottom:10 },
  tableCard:    { backgroundColor:Colors.white, borderRadius:14, borderWidth:1, borderColor:Colors.border, overflow:'hidden', marginBottom:16 },
  thead:        { flexDirection:'row', backgroundColor:Colors.bg, paddingVertical:10, paddingHorizontal:16, borderBottomWidth:1, borderBottomColor:Colors.border, alignItems:'center' },
  th:           { fontSize:10, fontWeight:'700', color:Colors.gray, textTransform:'uppercase', letterSpacing:0.4 },
  tr:           { flexDirection:'row', paddingVertical:14, paddingHorizontal:16, borderBottomWidth:1, borderBottomColor:Colors.border, alignItems:'center' },
  trTitle:      { fontSize:13, fontWeight:'700', color:Colors.dark, marginBottom:3 },
  trDesc:       { fontSize:11, color:Colors.gray },
  trMeta:       { fontSize:11, color:Colors.gray },
  typeBadge:    { flexDirection:'row', alignItems:'center', gap:4, paddingHorizontal:8, paddingVertical:3, borderRadius:6 },
  typeBadgeText:{ fontSize:10, fontWeight:'700' },
  openBtn:      { flexDirection:'row', alignItems:'center', gap:3 },
  openBtnText:  { fontSize:11, fontWeight:'700', color:Colors.orange },
  sectionLabel: { fontSize:10, fontWeight:'700', color:Colors.gray, textTransform:'uppercase', marginBottom:10, letterSpacing:0.5 },
  typePill:     { flexDirection:'row', alignItems:'center', gap:5, paddingHorizontal:12, paddingVertical:6, borderRadius:99, borderWidth:1, borderColor:Colors.border, backgroundColor:Colors.white },
  typePillActive: { backgroundColor:Colors.orangeLight, borderColor:Colors.orange },
  typePillText:   { fontSize:12, fontWeight:'500', color:Colors.gray },
  typePillTextActive: { color:Colors.orange },
  overlay:      { flex:1, backgroundColor:'rgba(0,0,0,0.5)', justifyContent:'center', alignItems:'center', padding:24 },
  sheet:        { backgroundColor:Colors.white, borderRadius:16, width:'100%', maxWidth:560, maxHeight:'82%', overflow:'hidden' },
  sheetHeader:  { flexDirection:'row', justifyContent:'space-between', alignItems:'flex-start', padding:20, borderBottomWidth:1, borderBottomColor:Colors.border, backgroundColor:Colors.bg },
  sheetTitle:   { fontSize:17, fontWeight:'800', color:Colors.dark },
  fileBtn:      { flexDirection:'row', alignItems:'center', justifyContent:'center', gap:8, backgroundColor:Colors.orange, borderRadius:10, paddingVertical:13, marginTop:20 },
  pickerRow:    { flexDirection:'row', justifyContent:'space-between', alignItems:'center', paddingHorizontal:18, paddingVertical:14, borderBottomWidth:1, borderBottomColor:Colors.bg },
  pickerText:   { fontSize:14, color:Colors.dark, fontWeight:'500', flex:1 },
});