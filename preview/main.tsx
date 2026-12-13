import { Button, Card, ConfigProvider, Divider, Select, Space, Switch, Tag, Typography, message } from "antd";
import zhCN from "antd/locale/zh_CN";
import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { DatasetTable } from "../src";
import type { ColumnItem } from "../src/DatasetTable";

interface DemoItem {
  id: number;
  name: string;
  age: number;
  address: string;
  email: string;
  status: "active" | "inactive";
  extra: Record<string, string>;
}

const DATA_COUNT_OPTIONS = [
  { value: 0, label: "0 (空)" },
  { value: 5, label: "5" },
  { value: 10, label: "10" },
  { value: 25, label: "25" },
  { value: 50, label: "50" },
  { value: 100, label: "100" },
];

const PAGE_SIZE_OPTIONS = [10, 15, 20, 30, 50, 100];

// height 演示选项: "auto" 表示不传, 按容器自动计算
const HEIGHT_OPTIONS = [
  { value: "auto", label: "自动" },
  { value: "300", label: "300" },
  { value: "400", label: "400" },
  { value: "500", label: "500" },
];

const baseColumns: ColumnItem<DemoItem>[] = [
  { key: "id", title: "ID", dataIndex: "id", width: 60, headerAlign: "center", bodyAlign: "center" },
  { key: "name", title: "姓名", dataIndex: "name", sorter: true, ellipsis: true },
  { key: "age", title: "年龄", dataIndex: "age", sorter: true, width: 80, headerAlign: "center", bodyAlign: "center" },
  { key: "address", title: "地址", dataIndex: "address", ellipsis: true },
  { key: "email", title: "邮箱", dataIndex: "email", ellipsis: true },
  { key: "status", title: "状态", dataIndex: "status", width: 80, headerAlign: "center", bodyAlign: "center" },
];

// 扩展列: 用于演示横向滚动 + 列固定 + 拖动列宽
const EXTRA_COLUMN_COUNT = 12;
const extraColumns: ColumnItem<DemoItem>[] = Array.from({ length: EXTRA_COLUMN_COUNT }, (_, index) => {
  const field = `f${index + 1}`;
  return {
    key: field,
    title: `扩展 ${index + 1}`,
    width: 120,
    ellipsis: true,
    render: ({ record }) => record.extra[field],
  };
});

const App: React.FC = () => {
  // 数据源
  const [dataCount, setDataCount] = useState(25);
  // 功能开关
  const [showSelection, setShowSelection] = useState(true);
  const [showExpandable, setShowExpandable] = useState(true);
  const [showRowAction, setShowRowAction] = useState(true);
  const [showPagination, setShowPagination] = useState(true);
  const [showExtraAction, setShowExtraAction] = useState(true);
  // 表格属性
  const [tableSize, setTableSize] = useState<"small" | "middle" | "large">("small");
  const [bordered, setBordered] = useState(false);
  const [loading, setLoading] = useState(false);
  // "auto" 表示不传 height, 按容器自动计算
  const [tableHeight, setTableHeight] = useState<string>("auto");
  // 分页
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  // 状态展示
  const [sortKey, setSortKey] = useState<string>();
  const [selectedCount, setSelectedCount] = useState(0);
  // 选中行 key 始终受控: 由父组件维护, 传给 selectionConfig
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  // 是否强制开启多选模式(挂载时生效, 开启后不可关闭)
  const [forcedSelectMode, setForcedSelectMode] = useState(false);
  // v1.1 新增能力
  const [resizable, setResizable] = useState(true);
  const [rowClickSelect, setRowClickSelect] = useState(true);
  const [wideColumns, setWideColumns] = useState(false);
  const [customZoneLabels, setCustomZoneLabels] = useState(false);

  const columns = useMemo<ColumnItem<DemoItem>[]>(
    () => (wideColumns ? [...baseColumns, ...extraColumns] : baseColumns),
    [wideColumns]
  );

  // 全量数据(按 dataCount 生成), 作为分页的源; 同时用于计算 totalCount
  const fullDataSource = useMemo<DemoItem[]>(() => {
    if (dataCount === 0) return [];
    return Array.from({ length: dataCount }, (_, i) => ({
      id: i + 1,
      name: `用户 ${i + 1}`,
      age: 20 + (i % 30),
      address: `地址 ${i + 1}`,
      email: `user${i + 1}@example.com`,
      status: (i % 3 === 0 ? "inactive" : "active") as "active" | "inactive",
      extra: Object.fromEntries(
        Array.from({ length: EXTRA_COLUMN_COUNT }, (_, index) => [`f${index + 1}`, `值 ${i + 1}-${index + 1}`])
      ),
    }));
  }, [dataCount]);

  // 当前页数据: 按 (page-1)*pageSize 切片
  const pagedDataSource = useMemo<DemoItem[]>(
    () => fullDataSource.slice((page - 1) * pageSize, page * pageSize),
    [fullDataSource, page, pageSize]
  );

  return (
    <div style={{ display: "flex", height: "100vh", background: "#f5f5f5" }}>
      {/* ─── 左侧配置面板 ─── */}
      <Sidebar>
        <Typography.Title level={5} style={{ margin: "0 0 16px" }}>
          DatasetTable Props
        </Typography.Title>

        {/* 数据源 */}
        <Section title="数据源">
          <Row>
            <Label style={{ margin: 0 }}>dataSource</Label>
            <Select
              size="small"
              value={dataCount}
              onChange={(v) => {
                setDataCount(v);
                setPage(1);
              }}
              style={{ width: 100 }}
              options={DATA_COUNT_OPTIONS}
            />
          </Row>
        </Section>

        {/* 表格属性 */}
        <Section title="表格属性">
          <Row>
            <Label style={{ margin: 0 }}>size</Label>
            <Select
              size="small"
              value={tableSize}
              onChange={setTableSize}
              style={{ width: 100 }}
              options={[
                { value: "small", label: "small" },
                { value: "middle", label: "middle" },
                { value: "large", label: "large" },
              ]}
            />
          </Row>
          <SwitchItem label="bordered" checked={bordered} onChange={setBordered} />
          <SwitchItem label="loading" checked={loading} onChange={setLoading} />
          <Row>
            <Label style={{ margin: 0 }}>height</Label>
            <Select
              size="small"
              value={tableHeight}
              onChange={setTableHeight}
              style={{ width: 100 }}
              options={HEIGHT_OPTIONS}
            />
          </Row>
        </Section>

        {/* 功能模块 */}
        <Section title="功能模块">
          <SwitchItem
            label="selectionConfig"
            desc={showSelection ? "手动开启" : "禁用"}
            checked={showSelection}
            onChange={setShowSelection}
          />
          <SwitchItem
            label="forcedSelectMode"
            desc="强制开启多选, 不可关闭"
            checked={forcedSelectMode}
            onChange={setForcedSelectMode}
          />
          <SwitchItem
            label="rowClickSelect"
            desc="点整行勾选"
            checked={rowClickSelect}
            onChange={setRowClickSelect}
          />
          <SwitchItem label="resizable" desc="拖动列宽" checked={resizable} onChange={setResizable} />
          <SwitchItem
            label="wideColumns"
            desc={`+${EXTRA_COLUMN_COUNT} 列, 测横向滚动`}
            checked={wideColumns}
            onChange={setWideColumns}
          />
          <SwitchItem
            label="zoneLabels"
            desc="自定义三个区域名"
            checked={customZoneLabels}
            onChange={setCustomZoneLabels}
          />
          <SwitchItem label="expandable" desc="行展开" checked={showExpandable} onChange={setShowExpandable} />
          <SwitchItem label="rowActionRender" desc="操作列" checked={showRowAction} onChange={setShowRowAction} />
          <SwitchItem label="paginationConfig" desc="分页" checked={showPagination} onChange={setShowPagination} />
          {showPagination && (
            <Row>
              <Label>pageSize</Label>
              <Select
                size="small"
                value={pageSize}
                onChange={(value) => {
                  setPageSize(value);
                  setPage(1);
                }}
                style={{ width: 100 }}
                options={PAGE_SIZE_OPTIONS.map((value) => ({ value, label: `${value} 条/页` }))}
              />
            </Row>
          )}
          <SwitchItem label="extraActionRender" desc="额外按钮" checked={showExtraAction} onChange={setShowExtraAction} />
        </Section>

        {/* 实时状态 */}
        <Section title="实时状态">
          <StatusItem label="当前排序" value={sortKey ?? "无"} color={sortKey ? "#1677ff" : undefined} />
          <StatusItem
            label="selectedRowKeys"
            value={
              selectedRowKeys.length
                ? selectedRowKeys.slice(0, 10).join(", ") + (selectedRowKeys.length > 10 ? " ..." : "")
                : "无"
            }
            color={selectedRowKeys.length > 0 ? "#1677ff" : undefined}
          />
          <StatusItem label="已选中" value={`${selectedCount} 项`} color={selectedCount > 0 ? "#1677ff" : undefined} />
        </Section>
      </Sidebar>

      {/* ─── 右侧预览区 ─── */}
      <div style={{ flex: 1, padding: 8, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <Card
          title={
            <Space>
              <span>预览</span>
              <Tag color="blue">Demo</Tag>
            </Space>
          }
          style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}
          styles={{ body: { flex: 1, overflow: "clip", display: "flex", flexDirection: "column", minHeight: 0 } }}
        >
          {/* forcedSelectMode 只在挂载时生效, 主动切换该开关时重挂载以演示效果;
              其他 prop 变化(如 size)不重挂载, 避免用户关闭多选后被重新打开 */}
          <DatasetTable<DemoItem>
            key={forcedSelectMode ? "forced" : "normal"}
            name="demo-table"
            rowKey="id"
            size={tableSize}
            columns={columns}
            dataSource={pagedDataSource}
            bordered={bordered}
            loading={loading}
            height={tableHeight === "auto" ? undefined : Number(tableHeight)}
            resizable={resizable}
            columnSettingConfig={
              customZoneLabels
                ? {
                    zoneLabels: { left: "冻结在左", normal: "自由滚动", right: "冻结在右" },
                  }
                : undefined
            }
            expandable={
              showExpandable
                ? {
                    expandedRowRender: (record) => (
                      <p style={{ margin: 0, color: "#666" }}>
                        {record.name} &mdash; {record.email} &mdash; {record.address}
                      </p>
                    ),
                  }
                : undefined
            }
            selectionConfig={
              showSelection
                ? {
                    displayColumnKeys: ["name", "age", "status"],
                    selectedRowKeys,
                    forcedSelectMode,
                    rowClickSelect,
                    batchActionRender: (records) => (
                      <Button type="primary" onClick={() => message.info(`批量操作 ${records.length} 条`)}>
                        批量操作
                      </Button>
                    ),
                    onChange: (_records, keys) => {
                      // keys 是唯一真相(含跨页未加载的记录), records 只用于批量操作
                      setSelectedRowKeys(keys);
                      setSelectedCount(keys.length);
                    },
                  }
                : undefined
            }
            rowActionRender={
              showRowAction
                ? (record) => (
                    <Button type="link" size="small" onClick={() => message.info(`查看: ${record.name}`)}>
                      查看
                    </Button>
                  )
                : undefined
            }
            paginationConfig={
              showPagination
                ? {
                    page,
                    pageSize,
                    totalCount: fullDataSource.length,
                    onChange: (p, ps) => {
                      setPage(p);
                      // 切换每页条数时回到第 1 页, 避免停留在不存在的页
                      if (ps !== pageSize) {
                        setPageSize(ps);
                        setPage(1);
                      }
                    },
                  }
                : undefined
            }
            extraActionRender={
              showExtraAction ? () => <Button onClick={() => message.info("自定义操作")}>自定义</Button> : undefined
            }
            onSortChange={setSortKey}
          />
        </Card>
      </div>
    </div>
  );
};

// ─── 辅助组件 ───

/** 左侧面板容器 */
const Sidebar: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    style={{
      width: 320,
      padding: "20px 16px",
      background: "#fff",
      borderRight: "1px solid #e8e8e8",
      overflow: "auto",
      flexShrink: 0,
    }}
  >
    {children}
  </div>
);

/** 配置分区(带分隔线标题) */
const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div style={{ marginBottom: 16 }}>
    <Divider
      titlePlacement="left"
      styles={{ content: { margin: 0 } }}
      style={{ margin: "0 0 8px", fontSize: 12, color: "#999" }}
    >
      {title}
    </Divider>
    {children}
  </div>
);

/** 开关组件(含标签和可选描述) */
const SwitchItem: React.FC<{
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  color?: string;
}> = ({ label, desc, checked, onChange, color }) => (
  <Row>
    <div>
      <code style={{ fontSize: 13 }}>{label}</code>
      {desc && (
        <Tag color={color} style={{ marginLeft: 8 }}>
          {desc}
        </Tag>
      )}
    </div>
    <Switch size="small" checked={checked} onChange={onChange} />
  </Row>
);

/** Flex 行(space-between 对齐) */
const Row: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 0" }}>{children}</div>
);

/** 等宽字体标签 */
const Label: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <code style={{ fontSize: 13, ...style }}>{children}</code>
);

/** 只读状态展示行 */
const StatusItem: React.FC<{ label: string; value: string; color?: string }> = ({ label, value, color }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 0" }}>
    <span style={{ fontSize: 13, color: "#666" }}>{label}</span>
    <Tag color={color} style={{ margin: 0 }}>
      {value}
    </Tag>
  </div>
);

// ─── Entry ───

interface RootContainer extends HTMLElement {
  __reactRoot?: ReturnType<typeof createRoot>;
}

const container = document.getElementById("root") as RootContainer;
if (!container) throw new Error("Failed to find the root element");

let root = container.__reactRoot;
if (!root) {
  root = createRoot(container);
  container.__reactRoot = root;
}

root.render(
  <ConfigProvider locale={zhCN}>
    <App />
  </ConfigProvider>
);
