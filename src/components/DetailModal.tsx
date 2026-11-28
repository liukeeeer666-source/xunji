import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Crosshair,
  Edit3,
  Expand,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { MapProvider, NavMode, PhotoRecord } from '../types';
import {
  formatCoordinate,
  parseManualCoordinate,
  wgs84ToBd09,
  wgs84ToGcj02,
} from '../utils/coordTransform';
import { launchMapNavigation } from '../utils/mapLauncher';
import { loadOriginalPhoto, shareSinglePhoto } from '../services/storageService';
import { getCurrentGpsPosition } from '../services/nativeBridge';

interface DetailModalProps {
  record: PhotoRecord;
  defaultNavMode: NavMode;
  availableTags: string[];
  onClose: () => void;
  onAddCustomTag: (tag: string) => void;
  onUpdate: (updated: PhotoRecord) => Promise<void>;
  onDelete: (record: PhotoRecord) => Promise<void>;
  onToast: (msg: string) => void;
}

function formatFullTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const DetailModal: React.FC<DetailModalProps> = ({
  record,
  defaultNavMode,
  availableTags,
  onClose,
  onAddCustomTag,
  onUpdate,
  onDelete,
  onToast,
}) => {
  const [fullImg, setFullImg] = useState<string>(record.thumbnailDataUrl);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [navMode, setNavMode] = useState<NavMode>(defaultNavMode);

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(record.title);
  const [editNote, setEditNote] = useState(record.note);
  const [editTags, setEditTags] = useState<string[]>(record.tags);
  const [newTagInput, setNewTagInput] = useState('');
  const [editLat, setEditLat] = useState<number | null>(record.latitude);
  const [editLng, setEditLng] = useState<number | null>(record.longitude);
  const [manualCoord, setManualCoord] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let active = true;
    loadOriginalPhoto(record).then((url) => {
      if (active) setFullImg(url);
    });
    return () => {
      active = false;
    };
  }, [record]);

  const hasCoord = record.latitude !== null && record.longitude !== null;

  const handleNavigate = async (provider: MapProvider) => {
    if (record.latitude === null || record.longitude === null) {
      onToast('该照片尚未记录位置，请先点击编辑补充坐标');
      return;
    }
    const result = await launchMapNavigation(
      provider,
      record.latitude,
      record.longitude,
      record.title,
      navMode
    );
    onToast(result.message);
  };

  const handleCopyCoords = async () => {
    if (record.latitude === null || record.longitude === null) return;
    const gcj = wgs84ToGcj02(record.latitude, record.longitude);
    const bd = wgs84ToBd09(record.latitude, record.longitude);
    const text = [
      `地点：${record.title}`,
      `GPS (WGS-84)：${record.latitude.toFixed(6)}, ${record.longitude.toFixed(6)}`,
      `高德 (GCJ-02)：${gcj.lat.toFixed(6)}, ${gcj.lng.toFixed(6)}`,
      `百度 (BD-09)：${bd.lat.toFixed(6)}, ${bd.lng.toFixed(6)}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onToast('已复制全部坐标系经纬度');
    } catch {
      onToast('复制失败，请手动长按坐标复制');
    }
  };

  const handleShare = async () => {
    try {
      await shareSinglePhoto(record);
    } catch {
      onToast('分享已取消或暂不可用');
    }
  };

  const handleRelocateInEdit = async () => {
    try {
      const pos = await getCurrentGpsPosition();
      setEditLat(pos.latitude);
      setEditLng(pos.longitude);
      onToast('已更新为当前 GPS 位置');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '获取定位失败');
    }
  };

  const handleApplyManualInEdit = () => {
    const parsed = parseManualCoordinate(manualCoord);
    if (!parsed) {
      onToast('坐标格式无效，请输入如 39.908722, 116.397499');
      return;
    }
    setEditLat(parsed.lat);
    setEditLng(parsed.lng);
    setManualCoord('');
    onToast('已填入新坐标');
  };

  const handleSaveEdit = async () => {
    const updated: PhotoRecord = {
      ...record,
      title: editTitle.trim() || record.title,
      note: editNote.trim(),
      tags: editTags,
      latitude: editLat,
      longitude: editLng,
      locationSource:
        editLat !== record.latitude || editLng !== record.longitude
          ? editLat !== null
            ? 'manual'
            : 'none'
          : record.locationSource,
    };
    await onUpdate(updated);
    setEditing(false);
    onToast('修改已保存');
  };

  const handleAddTag = () => {
    const clean = newTagInput.trim().slice(0, 12);
    if (!clean) return;
    onAddCustomTag(clean);
    if (!editTags.includes(clean)) {
      setEditTags((prev) => [...prev, clean]);
    }
    setNewTagInput('');
  };

  return (
    <>
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h2 className="modal-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {editing ? '编辑寻迹记录' : record.title}
            </h2>
            <button className="modal-close" onClick={onClose} aria-label="关闭">
              <X size={18} />
            </button>
          </div>

          <div className="modal-body">
            {/* 高清照片 */}
            <div className="detail-img-wrap" onClick={() => setLightboxOpen(true)}>
              <img src={fullImg} alt={record.title} className="detail-img" />
              <div className="zoom-hint">
                <Expand size={12} />
                <span>点击查看大图</span>
              </div>
            </div>

            {editing ? (
              /* ==================== 编辑模式 ==================== */
              <>
                <div className="field-group">
                  <label className="field-label">地点名称</label>
                  <input
                    className="text-input"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    maxLength={40}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label">备注说明</label>
                  <textarea
                    className="text-area"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="补充路线特征、车位号或提醒..."
                    maxLength={300}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label">坐标位置（WGS-84）</label>
                  <div className="loc-status-card">
                    <div className="coord-text">
                      {editLat !== null && editLng !== null
                        ? formatCoordinate(editLat, editLng)
                        : '暂无坐标'}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="inline-link-btn"
                        onClick={handleRelocateInEdit}
                      >
                        <RefreshCw size={13} />
                        <span>用当前位置更新</span>
                      </button>
                    </div>
                    <div className="custom-tag-row">
                      <input
                        className="text-input"
                        style={{ padding: '8px 11px', fontSize: 13 }}
                        placeholder="手动输入：纬度, 经度"
                        value={manualCoord}
                        onChange={(e) => setManualCoord(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleApplyManualInEdit}
                      >
                        <Crosshair size={14} />
                        <span>填入</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label">分类标签</label>
                  <div className="tag-selector">
                    {availableTags.map((tag) => {
                      const selected = editTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`tag-chip ${selected ? 'selected' : ''}`}
                          onClick={() =>
                            setEditTags((prev) =>
                              prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                            )
                          }
                        >
                          {selected && <Check size={13} />}
                          <span>{tag}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="custom-tag-row">
                    <input
                      className="text-input"
                      style={{ padding: '8px 11px', fontSize: 13 }}
                      placeholder="新增标签"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      maxLength={12}
                    />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={handleAddTag}>
                      <Plus size={14} />
                      <span>添加</span>
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1 }}
                    onClick={() => setEditing(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={handleSaveEdit}
                  >
                    <Check size={17} />
                    <span>保存修改</span>
                  </button>
                </div>
              </>
            ) : (
              /* ==================== 详情与导航模式 ==================== */
              <>
                {/* 一键导航面板 */}
                <div className="nav-panel">
                  <div className="nav-panel-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 15 }}>
                      <Navigation size={16} color="var(--accent)" />
                      <span>一键地图导航</span>
                    </div>
                    <div className="segmented">
                      {(
                        [
                          { id: 'driving', label: '驾车' },
                          { id: 'walking', label: '步行' },
                          { id: 'riding', label: '骑行' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`seg-btn ${navMode === item.id ? 'active' : ''}`}
                          onClick={() => setNavMode(item.id)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {hasCoord ? (
                    <div className="nav-btn-grid">
                      <button
                        type="button"
                        className="nav-app-btn amap"
                        onClick={() => handleNavigate('amap')}
                      >
                        <Navigation size={17} />
                        <span>高德地图</span>
                      </button>
                      <button
                        type="button"
                        className="nav-app-btn baidu"
                        onClick={() => handleNavigate('baidu')}
                      >
                        <Navigation size={17} />
                        <span>百度地图</span>
                      </button>
                      <button
                        type="button"
                        className="nav-app-btn apple"
                        onClick={() => handleNavigate('apple')}
                      >
                        <MapPin size={16} />
                        <span>苹果自带地图（兜底）</span>
                      </button>
                    </div>
                  ) : (
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      该照片暂未记录坐标，点击下方「编辑」可补充定位后发起导航。
                    </div>
                  )}
                </div>

                {/* 备注与标签 */}
                {(record.note || record.tags.length > 0) && (
                  <div className="loc-status-card">
                    {record.note && (
                      <div style={{ fontSize: 14.5, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                        {record.note}
                      </div>
                    )}
                    {record.tags.length > 0 && (
                      <div className="card-tags">
                        {record.tags.map((tag) => (
                          <span key={tag} className="mini-tag">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 时间与坐标元数据 */}
                <div className="loc-status-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--text-secondary)' }}>
                    <Clock size={14} />
                    <span>拍摄时间：{formatFullTime(record.capturedAt)}</span>
                  </div>
                  {hasCoord && (
                    <div className="loc-status-top" style={{ marginTop: 2 }}>
                      <div className="coord-text">
                        坐标：{formatCoordinate(record.latitude!, record.longitude!)}
                        {record.accuracy ? ` (±${record.accuracy}m)` : ''}
                      </div>
                      <button type="button" className="inline-link-btn" onClick={handleCopyCoords}>
                        <Copy size={12} />
                        <span>复制</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 底部管理操作 */}
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1 }}
                    onClick={() => setEditing(true)}
                  >
                    <Edit3 size={16} />
                    <span>编辑</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1 }}
                    onClick={handleShare}
                  >
                    <Share2 size={16} />
                    <span>导出原图</span>
                  </button>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      className="btn btn-danger-soft"
                      onClick={() => setConfirmDelete(true)}
                      aria-label="删除"
                    >
                      <Trash2 size={16} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      style={{ background: 'var(--danger)', color: '#fff' }}
                      onClick={() => onDelete(record)}
                    >
                      确认删除
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 全屏大图查看器 */}
      {lightboxOpen && (
        <div className="lightbox" onClick={() => setLightboxOpen(false)}>
          <button
            type="button"
            className="lightbox-close"
            onClick={() => setLightboxOpen(false)}
            aria-label="关闭大图"
          >
            <X size={22} />
          </button>
          <img src={fullImg} alt={record.title} onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </>
  );
};
