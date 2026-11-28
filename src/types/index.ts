// 寻迹核心数据类型定义

/** 主题模式：浅色、深色、跟随系统 */
export type ThemeMode = 'light' | 'dark' | 'system';

/** 导航出行方式：驾车、步行、骑行 */
export type NavMode = 'driving' | 'walking' | 'riding';

/** 地图应用类型 */
export type MapProvider = 'amap' | 'baidu' | 'apple';

/** 定位来源 */
export type LocationSource = 'gps' | 'exif' | 'manual' | 'none';

/** 坐标系点位 */
export interface LatLng {
  lat: number;
  lng: number;
}

/** 单条照片寻迹记录（元数据） */
export interface PhotoRecord {
  /** 唯一标识 */
  id: string;
  /** 用户填写的地点名称或备注 */
  title: string;
  /** 详细补充说明 */
  note: string;
  /** 分类标签列表 */
  tags: string[];
  /** WGS-84 纬度（GPS 原始标准） */
  latitude: number | null;
  /** WGS-84 经度（GPS 原始标准） */
  longitude: number | null;
  /** GPS 定位精度（米） */
  accuracy: number | null;
  /** 定位来源 */
  locationSource: LocationSource;
  /** 拍摄时间戳（毫秒） */
  capturedAt: number;
  /** 创建入库时间戳（毫秒） */
  createdAt: number;
  /** 原图文件名（存储在沙盒或 IndexedDB 中的 key） */
  imageFileName: string;
  /** 缩略图 DataURL（用于列表极速渲染） */
  thumbnailDataUrl: string;
  /** 原图估算字节数 */
  fileSize?: number;
}

/** 拍照或相册导入后的待保存草稿 */
export interface CaptureDraft {
  /** 原图 DataURL */
  imageDataUrl: string;
  /** 缩略图 DataURL */
  thumbnailDataUrl: string;
  /** 原图字节数 */
  fileSize: number;
  /** 识别到的 WGS-84 纬度 */
  latitude: number | null;
  /** 识别到的 WGS-84 经度 */
  longitude: number | null;
  /** 定位精度（米） */
  accuracy: number | null;
  /** 定位来源 */
  locationSource: LocationSource;
  /** 拍摄时间 */
  capturedAt: number;
  /** 入口来源：拍照或相册导入 */
  entryType: 'camera' | 'album';
}

/** 应用设置 */
export interface AppSettings {
  theme: ThemeMode;
  defaultNavMode: NavMode;
  viewMode: 'grid' | 'list';
  customTags: string[];
}

/** 默认内置分类标签 */
export const DEFAULT_TAGS = ['停车', '美食', '风景', '钓点', '打卡', '工作', '生活'];
