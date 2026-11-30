import { CheckSquareOutlined, StopOutlined } from "@ant-design/icons";
import { Button, Flex, Pagination, Space } from "antd";
import { memo } from "react";
import ColumnSetting from "./ColumnSetting";
import SelectedPopover from "./SelectedPopover";
import type { ColumnConfig, ColumnItem, ColumnSettingConfig, PaginationConfig, SelectionConfig } from "./types";

// 右侧(分页 + 列设置): 与左侧选择区域通过 memo 隔离, 选中项变化时不重渲染
interface FooterRightProps {
  paginationConfig?: PaginationConfig;
  columnConfigs: ColumnConfig[];
  onColumnConfigChange: (configs: ColumnConfig[]) => void;
  onResetColumnConfig: () => void;
  columnSettingConfig?: ColumnSettingConfig;
}

const FooterRight = memo(function FooterRight({
  paginationConfig,
  columnConfigs,
  onColumnConfigChange,
  onResetColumnConfig,
  columnSettingConfig,
}: FooterRightProps) {
  return (
    <Flex flex="50%" gap={8} justify="flex-end">
      {paginationConfig && (
        <Pagination
          current={Number(paginationConfig.page ?? 1)}
          pageSize={Number(paginationConfig.pageSize ?? 15)}
          total={paginationConfig.totalCount}
          showSizeChanger={true}
          pageSizeOptions={
            paginationConfig.pageSizeOptions?.length ? paginationConfig.pageSizeOptions : [10, 15, 20, 30, 50, 100]
          }
          onChange={paginationConfig.onChange}
        />
      )}
      <ColumnSetting
        columnConfigs={columnConfigs}
        onChange={onColumnConfigChange}
        onReset={onResetColumnConfig}
        settingConfig={columnSettingConfig}
      />
    </Flex>
  );
});

export interface TableFooterProps<RecordType> {
  rowKey: string;
  columns: ColumnItem<RecordType>[];
  selectionConfig?: SelectionConfig<RecordType>;
  isSelectMode: boolean;
  selectedRows: RecordType[];
  selectedCount: number;
  onOpenSelectMode: () => void;
  onCloseSelectMode: () => void;
  onSelectedRowsChange: (records: RecordType[]) => void;
  extraActionRender?: () => React.ReactNode;
  paginationConfig?: PaginationConfig;
  columnConfigs: ColumnConfig[];
  onColumnConfigChange: (configs: ColumnConfig[]) => void;
  onResetColumnConfig: () => void;
  columnSettingConfig?: ColumnSettingConfig;
}

/** 表格页脚: 左侧是选择态相关操作, 右侧是分页与列设置 */
function TableFooterInner<RecordType extends Record<keyof RecordType, unknown>>(props: TableFooterProps<RecordType>) {
  const {
    rowKey,
    columns,
    selectionConfig,
    isSelectMode,
    selectedRows,
    selectedCount,
    onOpenSelectMode,
    onCloseSelectMode,
    onSelectedRowsChange,
    extraActionRender,
    paginationConfig,
    columnConfigs,
    onColumnConfigChange,
    onResetColumnConfig,
    columnSettingConfig,
  } = props;

  const renderLeft = () => {
    if (!selectionConfig) return extraActionRender?.();
    if (!isSelectMode) {
      return (
        <>
          <Button type="default" icon={<CheckSquareOutlined />} onClick={onOpenSelectMode}>
            开启多选
          </Button>
          {extraActionRender?.()}
        </>
      );
    }
    return (
      <>
        <Space.Compact>
          {/* 强制多选模式下不渲染关闭按钮, 多选不可关闭 */}
          {!selectionConfig.forcedSelectMode && (
            <Button type="default" icon={<StopOutlined />} onClick={onCloseSelectMode}>
              关闭多选
            </Button>
          )}
          <SelectedPopover<RecordType>
            rowKey={rowKey}
            dataColumns={columns}
            displayColumnKeys={selectionConfig.displayColumnKeys}
            dataSource={selectedRows}
            totalCount={selectedCount}
            onChange={onSelectedRowsChange}
          />
        </Space.Compact>
        {selectionConfig.batchActionRender?.(selectedRows)}
      </>
    );
  };

  return (
    <Flex justify="space-between" align="center" style={{ width: "100%" }}>
      <Flex flex="50%" gap={8} justify="flex-start">
        {renderLeft()}
      </Flex>
      <FooterRight
        paginationConfig={paginationConfig}
        columnConfigs={columnConfigs}
        onColumnConfigChange={onColumnConfigChange}
        onResetColumnConfig={onResetColumnConfig}
        columnSettingConfig={columnSettingConfig}
      />
    </Flex>
  );
}

// memo 不保留泛型, 用 as 断言保留 RecordType 签名
const TableFooter = memo(TableFooterInner) as typeof TableFooterInner;

export default TableFooter;
