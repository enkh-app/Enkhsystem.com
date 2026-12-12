import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { workspaceRecoveryText, translateWorkspaceRecoveryNotice, RecoveryCopyKey } from '../workspace-recovery-copy';
import { requireWorkspaceOwner } from '../workspace-owner';
import { AppHeader } from '../components/app-header';
import { SeoHead } from '../components/seo-head';
import { AdminApiError, getAuthState, getCloudWorkspace, importCloudWorkspace, syncCloudWorkspace } from '../api';
import { actionIdForSession, BackupInspection, clearWorkspace, deleteSession, exportLocalWorkspace, inspectWorkspaceBackup, loadWorkspace, preserveLocalWorkspaceBackup, replaceWorkspaceSafely, restoreWorkspaceBackup, saveWorkspace, workspaceSessionLabel, WorkspaceSession, WorkspaceState } from '../workspace-store';
import { backgroundWorkspaceSync, workspaceSyncLabel, WorkspaceSyncSnapshot } from '../workspace-sync';
import { syncLabelKey, useI18n } from '../i18n';

export default function WorkspaceScreen() {
  const { t, language } = useI18n();
  const r = (key: RecoveryCopyKey, values?: Record<string,string|number>) => workspaceRecoveryText(language, key, values);
  const [state, setState] = useState<WorkspaceState>({ version: 1, sessions: [], entries: [] });
  const [issue, setIssue] = useState<'unavailable' | 'corrupt' | undefined>();
  const [confirming, setConfirming] = useState('');
  const [cloud, setCloud] = useState<{ authenticated: boolean; ownerId?: string; revision: number; workspace: WorkspaceState | null }>({ authenticated: false, revision: 0, workspace: null });
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudNotice, setCloudNotice] = useState('');
  const [backup, setBackup] = useState<BackupInspection>(() => inspectWorkspaceBackup());
  const [confirmingRestore, setConfirmingRestore] = useState(false);
  const [showCloudDetails, setShowCloudDetails] = useState(false);
  const [showBackupDetails, setShowBackupDetails] = useState(false);
  const [sync, setSync] = useState<WorkspaceSyncSnapshot>(backgroundWorkspaceSync.getSnapshot());

  useEffect(() => { const unsubscribe = backgroundWorkspaceSync.subscribe(() => setSync(backgroundWorkspaceSync.getSnapshot())); return () => { unsubscribe(); }; }, []);

  const reload = useCallback(() => {
    const loaded = loadWorkspace();
    setState(loaded.state);
    setIssue(loaded.issue);
    setBackup(inspectWorkspaceBackup());
  }, []);
  useFocusEffect(reload);

  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      try {
        const ownerId = await requireWorkspaceOwner();
        if (!active) return;
        const remote = await getCloudWorkspace();
        if (active) setCloud({ authenticated: true, ownerId, revision: remote.revision, workspace: remote.workspace as WorkspaceState | null });
      } catch { if (active) setCloudNotice(r('cloudUnavailable')); }
    })();
    return () => { active = false; };
  }, []));

  const importLocal = async () => {
    setCloudBusy(true); setCloudNotice('');
    if (cloud.workspace) { setCloudNotice(r('noMerge')); setCloudBusy(false); return; }
    if (!preserveLocalWorkspaceBackup()) { setCloudNotice(r('backupBeforeImport')); setCloudBusy(false); return; }
    try { await requireWorkspaceOwner(cloud.ownerId || ''); const saved = await importCloudWorkspace(state, cloud.ownerId); setCloud({ authenticated: true, ownerId: cloud.ownerId, revision: saved.revision, workspace: saved.workspace as WorkspaceState }); await backgroundWorkspaceSync.bind(saved.revision, state, cloud.ownerId); setBackup(inspectWorkspaceBackup()); setCloudNotice(r('imported')); }
    catch (error) { setCloudNotice(error instanceof AdminApiError && error.code === 'WORKSPACE_IDENTITY_CONFLICT' ? r('cloudUnavailable') : error instanceof AdminApiError && error.status === 409 ? r('cloudExists') : r('importFailed')); }
    finally { setCloudBusy(false); }
  };
  const syncLocal = async () => {
    setCloudBusy(true); setCloudNotice('');
    try { await requireWorkspaceOwner(cloud.ownerId || ''); if (sync.phase === 'conflict') throw new Error('WORKSPACE_RECOVERY_REQUIRED'); const expectedRevision = backgroundWorkspaceSync.getSnapshot().revision || cloud.revision; const saved = await syncCloudWorkspace(state, expectedRevision, cloud.ownerId); setCloud({ authenticated: true, revision: saved.revision, workspace: saved.workspace as WorkspaceState }); await backgroundWorkspaceSync.bind(saved.revision, state); setCloudNotice(r('synced')); }
    catch (error) { setCloudNotice(error instanceof AdminApiError && error.status === 409 ? r('conflict') : r('syncFailed')); }
    finally { setCloudBusy(false); }
  };
  const loadCloud = async () => {
    try { await requireWorkspaceOwner(cloud.ownerId || ''); } catch { setCloudNotice(r('cloudUnavailable')); return; }
    if (cloud.workspace && replaceWorkspaceSafely(cloud.workspace)) { setState(cloud.workspace); setBackup(inspectWorkspaceBackup()); void backgroundWorkspaceSync.bind(cloud.revision, cloud.workspace, cloud.ownerId); setCloudNotice(r('cloudLoaded')); }
    else setCloudNotice(r('cloudLoadFailed'));
  };
  const restoreBackup = () => {
    const restored = restoreWorkspaceBackup();
    if (!restored) { setCloudNotice(r('invalidRestore')); setConfirmingRestore(false); return; }
    setState(restored.state);
    setBackup(inspectWorkspaceBackup());
    backgroundWorkspaceSync.markLocalDivergent();
    setConfirmingRestore(false);
    setCloudNotice(r('restored',{revision:cloud.revision}));
  };
  const exportLocal = () => {
    const raw = exportLocalWorkspace();
    if (!raw || typeof document === 'undefined') { setCloudNotice(r('exportUnavailable')); return; }
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'enkh-workspace-backup.json'; link.click(); URL.revokeObjectURL(url);
    setCloudNotice(r('exported'));
  };

  const open = (session: WorkspaceSession) => {
    if (session.type === 'chat') router.push({ pathname: '/chat', params: { sessionId: session.id } });
    else if (session.type === 'search') router.push({ pathname: '/search', params: { sessionId: session.id } });
    else {
      const actionId = actionIdForSession(state, session.id);
      if (actionId === 'text') { router.push({ pathname: '/action/[id]', params: { id: 'text', sessionId: session.id } }); return; }
      const path = actionId === 'message' ? '/action-message' : actionId === 'document' ? '/action-document' : actionId === 'calculation' ? '/tools/calculation' : '/tools';
      router.push({ pathname: path, params: { sessionId: session.id } });
    }
  };

  const remove = (session: WorkspaceSession) => { const next = deleteSession(state, session.id); if (saveWorkspace(next)) { setState(next); setConfirming(''); backgroundWorkspaceSync.schedule(next); } };
  const clearAll = () => { const next: WorkspaceState = { version: 1, sessions: [], entries: [] }; if (clearWorkspace()) { setState(next); setConfirming(''); backgroundWorkspaceSync.schedule(next); } };

  return (
    <SafeAreaView style={styles.page}>
      <SeoHead title="ENKH Workspace" description={r('description')} path="/workspace" noIndex />
      <AppHeader active="workspace" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headingRow}>
          <View style={styles.headingText}><Text accessibilityRole="header" style={styles.title}>{t('workspace.title')}</Text><Text style={styles.subtitle}>{t('workspace.subtitle')}</Text></View>
          <Pressable accessibilityRole="button" onPress={() => router.push('/chat')} style={styles.newButton}><Text style={styles.newButtonText}>{t('workspace.newChat')}</Text></Pressable>
        </View>

        {issue && <View style={styles.notice}><Text style={styles.noticeTitle}>{issue === 'corrupt' ? r('corrupt') : r('storageUnavailable')}</Text><Text style={styles.noticeText}>{r('safeEmpty')}</Text></View>}

          {cloud.authenticated && <View style={styles.cloudCard}><Text style={styles.cardEyebrow}>{t('workspace.cloud')}</Text><Text style={styles.cloudStatus}>{sync.recovery ? r('recoveryRequired') : t(syncLabelKey(sync.phase))}</Text><Text style={styles.noticeText}>{!!sync.recovery ? r('legacySummary', {total:state.sessions.length,chat:state.sessions.filter(x=>x.type==='chat').length,search:state.sessions.filter(x=>x.type==='search').length,action:state.sessions.filter(x=>x.type==='action').length}) : cloud.workspace ? t('account.cloudActive') : t('workspace.empty')}</Text><View style={styles.cloudActions}>{!!sync.recovery ? <>{cloud.workspace ? <Pressable disabled={cloudBusy} accessibilityRole="button" onPress={loadCloud} style={styles.newButton}><Text style={styles.newButtonText}>{r('continueCloud')}</Text></Pressable> : <Pressable disabled={cloudBusy} accessibilityRole="button" onPress={() => void importLocal()} style={styles.newButton}><Text style={styles.newButtonText}>{r('associate')}</Text></Pressable>}<Pressable accessibilityRole="button" onPress={() => { if (preserveLocalWorkspaceBackup()) { setBackup(inspectWorkspaceBackup()); setCloudNotice(r('backupSaved')); } else setCloudNotice(r('backupFailed')); }} style={styles.cancel}><Text style={styles.cancelText}>{r('preserve')}</Text></Pressable><Pressable accessibilityRole="button" onPress={exportLocal} style={styles.cancel}><Text style={styles.cancelText}>{r('export')}</Text></Pressable></> : !cloud.workspace ? <Pressable disabled={cloudBusy} accessibilityRole="button" onPress={() => void importLocal()} style={styles.newButton}><Text style={styles.newButtonText}>{t('workspace.import')}</Text></Pressable> : <><Pressable disabled={cloudBusy} accessibilityRole="button" onPress={() => void syncLocal()} style={styles.newButton}><Text style={styles.newButtonText}>{t('workspace.sync')}</Text></Pressable><Pressable disabled={cloudBusy} accessibilityRole="button" onPress={loadCloud} style={styles.cancel}><Text style={styles.cancelText}>{t('workspace.load')}</Text></Pressable></>}</View><Pressable accessibilityRole="button" onPress={() => setShowCloudDetails((value) => !value)} style={styles.detailsButton}><Text style={styles.detailsText}>{showCloudDetails ? t('common.hideDetails') : t('common.details')}</Text></Pressable>{showCloudDetails && <Text style={styles.secondaryMeta}>Cloud revision {cloud.revision}</Text>}</View>}
        {!!cloudNotice && <Text accessibilityLiveRegion="polite" style={styles.warning}>{translateWorkspaceRecoveryNotice(cloudNotice,language,{revision:cloud.revision})}</Text>}

        {backup.exists && <View style={styles.backupCard}>
          <Text style={styles.cardEyebrow}>{r('backupHeading')}</Text><Text style={styles.backupTitle}>Local backup {backup.valid ? r('ready') : r('unreadable')}</Text>
          {backup.valid ? <>
            <Text style={styles.noticeText}>{r('summary',{total:backup.sessionCount,...backup.counts})}</Text>
            <Pressable accessibilityRole="button" onPress={() => setShowBackupDetails((value) => !value)} style={styles.detailsButton}><Text style={styles.detailsText}>{showBackupDetails ? r('hideBackup') : r('backupDetails')}</Text></Pressable>{showBackupDetails && <Text style={styles.backupMeta}>Schema v{backup.schemaVersion}{backup.timestamp ? ` · ${r('updated',{time:new Date(backup.timestamp).toLocaleString()})}` : ''}</Text>}
            {confirmingRestore ? <View style={styles.restoreConfirm}><Text style={styles.confirmText}>{r('restoreConfirm',{revision:cloud.revision})}</Text><Pressable accessibilityRole="button" onPress={restoreBackup} style={styles.confirmDelete}><Text style={styles.confirmDeleteText}>{r('restore')}</Text></Pressable><Pressable accessibilityRole="button" onPress={() => setConfirmingRestore(false)} style={styles.cancel}><Text style={styles.cancelText}>{r('cancel')}</Text></Pressable></View> : <Pressable accessibilityRole="button" onPress={() => setConfirmingRestore(true)} style={styles.restoreButton}><Text style={styles.restoreButtonText}>{r('restoreBackup')}</Text></Pressable>}
          </> : <Text style={styles.noticeText}>{r('invalidBackup')}</Text>}
        </View>}

        {!!sync.recovery ? null : !state.sessions.length ? (
          <View style={styles.empty}><Text style={styles.emptyTitle}>{t('workspace.empty')}</Text></View>
        ) : (
          <View style={styles.list}>
            {state.sessions.map((session) => (
              <View key={session.id} style={styles.session}>
                <Pressable accessibilityRole="link" accessibilityLabel={`${session.title} session нээх`} onPress={() => open(session)} style={({ pressed }) => [styles.openArea, pressed && styles.pressed]}>
                  <Text style={styles.kind}>{workspaceSessionLabel(state, session)}</Text><Text numberOfLines={2} style={styles.sessionTitle}>{session.title}</Text><Text style={styles.date}>{new Date(session.updatedAt).toLocaleString()}</Text>
                </Pressable>
                {confirming === session.id ? <View accessibilityLiveRegion="polite" style={styles.confirm}><Text style={styles.confirmText}>{r('deleteQuestion')}</Text><Pressable accessibilityRole="button" accessibilityLabel={`${session.title} session устгахыг батлах`} onPress={() => remove(session)} style={styles.confirmDelete}><Text style={styles.confirmDeleteText}>{r('yes')}</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={r('cancelDelete')} onPress={() => setConfirming('')} style={styles.cancel}><Text style={styles.cancelText}>{r('no')}</Text></Pressable></View> : <Pressable accessibilityRole="button" accessibilityLabel={`${session.title} session устгах`} onPress={() => setConfirming(session.id)} style={styles.deleteButton}><Text style={styles.deleteText}>{r('delete')}</Text></Pressable>}
              </View>
            ))}
          </View>
        )}

        {!!state.sessions.length && (confirming === 'all' ? <View style={styles.clearConfirm}><Text style={styles.confirmText}>{r('clearQuestion')}</Text><Pressable accessibilityRole="button" onPress={clearAll} style={styles.confirmDelete}><Text style={styles.confirmDeleteText}>{r('clearAll')}</Text></Pressable><Pressable accessibilityRole="button" onPress={() => setConfirming('')} style={styles.cancel}><Text style={styles.cancelText}>{r('cancel')}</Text></Pressable></View> : <Pressable accessibilityRole="button" accessibilityLabel={r('clearLabel')} onPress={() => setConfirming('all')} style={styles.clearButton}><Text style={styles.clearText}>{r('clearHistory')}</Text></Pressable>)}
        <Text style={styles.privacy}>{r('privacy')}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page:{flex:1,backgroundColor:'#F4F8FD'}, content:{width:'100%',maxWidth:960,alignSelf:'center',paddingHorizontal:20,paddingTop:38,paddingBottom:56},
  headingRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:16},headingText:{flex:1,minWidth:240},title:{fontSize:40,fontWeight:'900',color:'#171717'},subtitle:{marginTop:8,fontSize:15,lineHeight:22,color:'#686868'},
  newButton:{minHeight:48,justifyContent:'center',paddingHorizontal:18,borderRadius:14,backgroundColor:'#0B57D0'},newButtonText:{color:'#FFF',fontWeight:'800'},
  notice:{marginTop:24,padding:18,borderRadius:16,backgroundColor:'#FFF4E3',borderWidth:1,borderColor:'#E9C98B'},noticeTitle:{fontWeight:'800',color:'#6F4A13'},noticeText:{marginTop:5,color:'#765A31'},
  cloudCard:{marginTop:24,padding:18,borderRadius:16,backgroundColor:'#FFF',borderWidth:1,borderColor:'#D6E5D8'},cardEyebrow:{fontSize:10,fontWeight:'900',letterSpacing:1.4,color:'#7B96B3'},cloudStatus:{marginTop:8,fontSize:20,fontWeight:'900',color:'#185C32'},cloudActions:{marginTop:14,flexDirection:'row',flexWrap:'wrap',gap:8},detailsButton:{alignSelf:'flex-start',minHeight:44,justifyContent:'center',marginTop:8},detailsText:{fontSize:12,fontWeight:'800',color:'#486581'},secondaryMeta:{fontSize:12,lineHeight:18,color:'#829AB1'},warning:{marginTop:12,padding:10,borderRadius:10,backgroundColor:'#FFF4E3',color:'#6F4A13',fontSize:12},
  backupCard:{marginTop:16,padding:16,borderRadius:16,backgroundColor:'#F8FAFD',borderWidth:1,borderColor:'#DDE7F2'},backupTitle:{marginTop:7,fontSize:16,fontWeight:'800',color:'#486581'},backupMeta:{fontSize:12,color:'#6D6580'},restoreButton:{alignSelf:'flex-start',minHeight:44,justifyContent:'center',marginTop:10,paddingHorizontal:14,borderRadius:11,borderWidth:1,borderColor:'#AFC1D5',backgroundColor:'#FFF'},restoreButtonText:{color:'#486581',fontSize:13,fontWeight:'800'},restoreConfirm:{marginTop:14,gap:8},
  empty:{marginTop:28,minHeight:240,alignItems:'center',justifyContent:'center',padding:24,borderRadius:20,backgroundColor:'#FFF',borderWidth:1,borderColor:'#E1E1DD'},emptyTitle:{fontSize:20,fontWeight:'900',color:'#171717'},emptyText:{marginTop:9,maxWidth:480,textAlign:'center',fontSize:15,lineHeight:23,color:'#777'},
  list:{marginTop:28,gap:10},session:{minHeight:106,flexDirection:'row',alignItems:'center',borderRadius:18,backgroundColor:'#FFF',borderWidth:1,borderColor:'#E1E1DD'},openArea:{flex:1,minHeight:104,justifyContent:'center',padding:18},kind:{fontSize:10,letterSpacing:1.3,fontWeight:'900',color:'#777'},sessionTitle:{marginTop:6,fontSize:17,lineHeight:23,fontWeight:'800',color:'#171717'},date:{marginTop:5,fontSize:12,color:'#888'},
  deleteButton:{minWidth:76,minHeight:48,alignItems:'center',justifyContent:'center',marginRight:12,borderRadius:12,backgroundColor:'#F3F1EE'},deleteText:{fontSize:13,fontWeight:'800',color:'#8B2C20'},confirm:{marginRight:10,alignItems:'center',gap:4},confirmText:{fontSize:12,fontWeight:'800',color:'#6A3129'},confirmDelete:{minHeight:44,minWidth:58,alignItems:'center',justifyContent:'center',borderRadius:10,backgroundColor:'#8B2C20'},confirmDeleteText:{color:'#FFF',fontSize:12,fontWeight:'800'},cancel:{minHeight:44,minWidth:58,alignItems:'center',justifyContent:'center',borderRadius:10,backgroundColor:'#EEEDEA'},cancelText:{fontSize:12,fontWeight:'800',color:'#444'},clearButton:{alignSelf:'flex-start',minHeight:48,justifyContent:'center',marginTop:24,paddingHorizontal:16,borderRadius:12,borderWidth:1,borderColor:'#D8B8B2'},clearText:{fontSize:13,fontWeight:'800',color:'#8B2C20'},clearConfirm:{marginTop:24,alignSelf:'flex-start',flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},privacy:{marginTop:28,fontSize:12,lineHeight:19,color:'#888'},pressed:{opacity:.7},
});
