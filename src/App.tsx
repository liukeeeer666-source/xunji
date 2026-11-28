import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ImagePlus,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Moon,
  Navigation,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { DEFAULT_TAGS, type AppSettings, type CaptureDraft, type PhotoRecord } from './types';
import {
  addPhotoRecord,
  clearAllData,
  deletePhotoRecord,
  loadAllRecords,
  loadSettings,
  saveSettings,
  updatePhotoRecord,
} from './services/storageService';
import { capturePhotoWithGps, importPhotoFromAlbum } from './services/nativeBridge';
import { formatCoordinate } from './utils/coordTransform';
import { CaptureModal } from './components/CaptureModal';
import { DetailModal } from './components/DetailModal';
import { SettingsModal } from './components/SettingsModal';

function formatShortDate(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  if (d.getFullYear() === now.getFullYear()) {
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [records, setRecords] = useState<PhotoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'camera' | 'album' | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string>('全部');

  const [captureDraft, setCaptureDraft] = useState<CaptureDraft | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<PhotoRecord | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 触发轻量 Toast 提示
  const showToast = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  // 同步深浅色主题到根节点与状态栏 meta
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const resolved =
        settings.theme === 'system' ? (media.matches ? 'dark' : 'light') : settings.theme;
      document.documentElement.setAttribute('data-theme', resolved);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', resolved === 'dark' ? '#000000' : '#f5f5f7');
      }
    };
    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.theme]);

  // 首次加载本地记录
  const refreshRecords = async () => {
    const list = await loadAllRecords();
    setRecords(list);
  };

  useEffect(() => {
    refreshRecords()
      .catch(() => showToast('读取本地记录失败'))
      .finally(() => setLoading(false));
  }, []);

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleQuickToggleTheme = () => {
    const currentResolved = document.documentElement.getAttribute('data-theme') || 'light';
    const nextTheme = currentResolved === 'dark' ? 'light' : 'dark';
    handleUpdateSettings({ ...settings, theme: nextTheme });
    showToast(nextTheme === 'dark' ? '已切换至深色模式' : '已切换至浅色模式');
  };

  const handleToggleViewMode = () => {
    const nextMode = settings.viewMode === 'grid' ? 'list' : 'grid';
    handleUpdateSettings({ ...settings, viewMode: nextMode });
  };

  // 汇总全部可用标签（默认标签 + 用户自定义标签 + 已有记录中的标签）
  const availableTags = useMemo(() => {
    const set = new Set<string>([...DEFAULT_TAGS, ...settings.customTags]);
    for (const r of records) {
      for (const t of r.tags) set.add(t);
    }
    return Array.from(set);
  }, [records, settings.customTags]);

  // 顶部筛选标签（只展示“全部”+ 至少被使用过的标签 + 常用前几个）
  const filterTags = useMemo(() => {
    const used = new Set<string>();
    for (const r of records) {
      for (const t of r.tags) used.add(t);
    }
    return ['全部', ...Array.from(used), ...DEFAULT_TAGS.filter((t) => !used.has(t))];
  }, [records]);

  // 关键词与标签联合筛选
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((item) => {
      if (activeTag !== '全部' && !item.tags.includes(activeTag)) {
        return false;
      }
      if (!q) return true;
      const coordStr =
        item.latitude !== null && item.longitude !== null
          ? `${item.latitude.toFixed(4)},${item.longitude.toFixed(4)}`
          : '';
      return (
        item.title.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        coordStr.includes(q)
      );
    });
  }, [records, searchQuery, activeTag]);

  const handleAddCustomTag = (tag: string) => {
    if (DEFAULT_TAGS.includes(tag) || settings.customTags.includes(tag)) return;
    handleUpdateSettings({
      ...settings,
      customTags: [...settings.customTags, tag],
    });
  };

  // 拍照记录
  const handleCapture = async () => {
    setBusyAction('camera');
    try {
      const draft = await capturePhotoWithGps();
      if (draft) {
        setCaptureDraft(draft);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '打开相机失败，请检查相机权限');
    } finally {
      setBusyAction(null);
    }
  };

  // 从相册导入并读取 EXIF 位置
  const handleImportAlbum = async () => {
    setBusyAction('album');
    try {
      const draft = await importPhotoFromAlbum();
      if (draft) {
        setCaptureDraft(draft);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '相册读取失败，请检查相册权限');
    } finally {
      setBusyAction(null);
    }
  };

  // 保存新寻迹记录
  const handleSaveDraft = async (payload: {
    title: string;
    note: string;
    tags: string[];
    latitude: number | null;
    longitude: number | null;
    accuracy: number | null;
    locationSource: CaptureDraft['locationSource'];
  }) => {
    if (!captureDraft) return;
    const id = `xj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record: PhotoRecord = {
      id,
      title: payload.title,
      note: payload.note,
      tags: payload.tags,
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracy: payload.accuracy,
      locationSource: payload.locationSource,
      capturedAt: captureDraft.capturedAt,
      createdAt: Date.now(),
      imageFileName: `${id}.jpg`,
      thumbnailDataUrl: captureDraft.thumbnailDataUrl,
      fileSize: captureDraft.fileSize,
    };

    await addPhotoRecord(record, captureDraft.imageDataUrl);
    setCaptureDraft(null);
    await refreshRecords();
    showToast('已保存到寻迹');
  };

  const handleUpdateRecord = async (updated: PhotoRecord) => {
    await updatePhotoRecord(updated);
    setSelectedRecord(updated);
    await refreshRecords();
  };

  const handleDeleteRecord = async (record: PhotoRecord) => {
    await deletePhotoRecord(record);
    setSelectedRecord(null);
    await refreshRecords();
    showToast('已删除该记录');
  };

  const handleClearAll = async () => {
    await clearAllData();
    setRecords([]);
    showToast('已清空所有本地记录');
  };

  const isDarkNow =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="app-shell">
      {/* 顶部毛玻璃导航栏 */}
      <header className="top-header">
        <div className="header-row">
          <div className="brand-group">
            <h1 className="brand-title">寻迹</h1>
            <span className="brand-count">{records.length} 个地点</span>
          </div>
          <div className="header-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={handleToggleViewMode}
              aria-label="切换视图"
              title="切换网格/列表视图"
            >
              {settings.viewMode === 'grid' ? <List size={18} /> : <LayoutGrid size={18} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={handleQuickToggleTheme}
              aria-label="切换深浅主题"
              title="切换深浅模式"
            >
              {isDarkNow ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSettingsOpen(true)}
              aria-label="设置与备份"
              title="设置与数据备份"
            >
              <Settings size={18} />
            </button>
          </div>
        </div>

        {/* 搜索栏 */}
        <div className="search-bar">
          <Search size={16} className="search-icon" />
          <input
            className="search-input"
            placeholder="搜索地点名称、备注或标签..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="清空搜索"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* 分类标签筛选条 */}
        <div className="tag-strip">
          {filterTags.map((tag) => (
            <button
              key={tag}
              type="button"
              className={`tag-pill ${activeTag === tag ? 'active' : ''}`}
              onClick={() => setActiveTag(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
      </header>

      {/* 主内容区域 */}
      <main className="main-content">
        {loading ? (
          <div className="empty-state">
            <Loader2 size={28} className="spin" color="var(--accent)" />
            <p className="empty-desc">正在加载本地寻迹照片...</p>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon-ring">
              <MapPin size={34} />
            </div>
            <h2 className="empty-title">
              {records.length === 0 ? '开始记录你的第一个地点' : '没有找到匹配的寻迹照片'}
            </h2>
            <p className="empty-desc">
              {records.length === 0
                ? '随手拍照即可自动记住精确位置，下次打开点一下就能用高德或百度地图直达。'
                : '试试更换关键词，或切换回「全部」分类标签查看。'}
            </p>
            {records.length === 0 ? (
              <div className="empty-actions">
                <button type="button" className="btn btn-primary" onClick={handleCapture}>
                  <Camera size={17} />
                  <span>立即拍照记录</span>
                </button>
                <button type="button" className="btn btn-secondary" onClick={handleImportAlbum}>
                  <ImagePlus size={17} />
                  <span>从相册导入</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearchQuery('');
                  setActiveTag('全部');
                }}
              >
                重置筛选条件
              </button>
            )}
          </div>
        ) : settings.viewMode === 'grid' ? (
          /* 网格视图 */
          <div className="photo-grid">
            {filteredRecords.map((item) => {
              const hasCoord = item.latitude !== null && item.longitude !== null;
              return (
                <article
                  key={item.id}
                  className="photo-card"
                  onClick={() => setSelectedRecord(item)}
                >
                  <div className="card-thumb-wrap">
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.title}
                      className="card-thumb"
                      loading="lazy"
                    />
                    <span className={`coord-badge ${hasCoord ? '' : 'no-loc'}`}>
                      <MapPin size={10} />
                      <span>{hasCoord ? (item.locationSource === 'exif' ? 'EXIF定位' : '已定位') : '无位置'}</span>
                    </span>
                  </div>
                  <div className="card-body">
                    <div className="card-title-row">
                      <h3 className="card-title">{item.title}</h3>
                    </div>
                    <div className="card-meta-row">
                      <span className="card-date">{formatShortDate(item.capturedAt)}</span>
                      {hasCoord && (
                        <span
                          className="quick-nav-btn"
                          title="查看详情并导航"
                        >
                          <Navigation size={13} />
                        </span>
                      )}
                    </div>
                    {item.tags.length > 0 && (
                      <div className="card-tags">
                        {item.tags.slice(0, 2).map((t) => (
                          <span key={t} className="mini-tag">
                            {t}
                          </span>
                        ))}
                        {item.tags.length > 2 && (
                          <span className="mini-tag">+{item.tags.length - 2}</span>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* 列表视图 */
          <div className="photo-list">
            {filteredRecords.map((item) => {
              const hasCoord = item.latitude !== null && item.longitude !== null;
              return (
                <article
                  key={item.id}
                  className="list-card"
                  onClick={() => setSelectedRecord(item)}
                >
                  <img
                    src={item.thumbnailDataUrl}
                    alt={item.title}
                    className="list-thumb"
                    loading="lazy"
                  />
                  <div className="list-info">
                    <h3 className="card-title">{item.title}</h3>
                    <div className="list-note">
                      {item.note ||
                        (hasCoord
                          ? formatCoordinate(item.latitude!, item.longitude!)
                          : '暂未记录坐标')}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="card-date">{formatShortDate(item.capturedAt)}</span>
                      {item.tags.slice(0, 3).map((t) => (
                        <span key={t} className="mini-tag">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                  {hasCoord && (
                    <span className="quick-nav-btn" aria-label="发起导航">
                      <Navigation size={15} />
                    </span>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* 底部悬浮操作坞 */}
      <div className="bottom-dock-wrap">
        <div className="bottom-dock">
          <button
            type="button"
            className="dock-side-btn"
            onClick={handleImportAlbum}
            disabled={busyAction !== null}
          >
            {busyAction === 'album' ? <Loader2 size={17} className="spin" /> : <ImagePlus size={17} />}
            <span>相册</span>
          </button>

          <button
            type="button"
            className="dock-primary-btn"
            onClick={handleCapture}
            disabled={busyAction !== null}
          >
            {busyAction === 'camera' ? <Loader2 size={19} className="spin" /> : <Camera size={19} />}
            <span>{busyAction === 'camera' ? '准备中...' : '拍照记位'}</span>
          </button>

          <button
            type="button"
            className="dock-side-btn"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={17} />
            <span>备份</span>
          </button>
        </div>
      </div>

      {/* 拍照 / 相册导入确认弹窗 */}
      {captureDraft && (
        <CaptureModal
          draft={captureDraft}
          availableTags={availableTags}
          onClose={() => setCaptureDraft(null)}
          onAddCustomTag={handleAddCustomTag}
          onSave={handleSaveDraft}
        />
      )}

      {/* 详情与一键导航弹窗 */}
      {selectedRecord && (
        <DetailModal
          record={selectedRecord}
          defaultNavMode={settings.defaultNavMode}
          availableTags={availableTags}
          onClose={() => setSelectedRecord(null)}
          onAddCustomTag={handleAddCustomTag}
          onUpdate={handleUpdateRecord}
          onDelete={handleDeleteRecord}
          onToast={showToast}
        />
      )}

      {/* 设置与数据备份弹窗 */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          records={records}
          onClose={() => setSettingsOpen(false)}
          onChangeSettings={handleUpdateSettings}
          onRefreshRecords={refreshRecords}
          onClearAll={handleClearAll}
          onToast={showToast}
        />
      )}

      {/* Toast 轻提示 */}
      {toastMsg && <div className="toast">{toastMsg}</div>}
    </div>
  );
};

export default App;
