import { Button, Table, Select, Label, ListBox } from '@heroui/react';
import { useState, useMemo } from 'react';

import { type Transaction } from '@/api';
import { EmptyState } from '@/components/EmptyState';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { useTransactions, useLocalFunds, useDeleteTransaction } from '@/hooks/queries';

import { TransactionForm } from './TransactionForm';

export function TransactionPage() {
  const [showForm, setShowForm] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [selectedFundId, setSelectedFundId] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('');
  const [deletingTransaction, setDeletingTransaction] = useState<Transaction | null>(null);

  const { data: transactions = [], isLoading: txLoading } = useTransactions(
    selectedFundId ? parseInt(selectedFundId) : undefined,
    selectedType || undefined
  );
  const { data: funds = [], isLoading: fundsLoading } = useLocalFunds();

  const deleteMutation = useDeleteTransaction();

  const handleDelete = (id: number) => {
    deleteMutation.mutate(id, {
      onSuccess: () => setDeletingTransaction(null),
    });
  };

  const handleDeleteClick = (transaction: Transaction) => {
    setDeletingTransaction(transaction);
  };

  const handleEdit = (transaction: Transaction) => {
    setEditingTransaction(transaction);
    setShowForm(true);
  };

  const handleFormSuccess = (_tx: Transaction) => {
    setEditingTransaction(null);
    setShowForm(false);
  };

  const handleFormCancel = () => {
    setShowForm(false);
    setEditingTransaction(null);
  };

  const fundMap = useMemo(() => new Map(funds.map((f) => [f.id, f])), [funds]);

  if (txLoading || fundsLoading) {
    return <LoadingSpinner />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">交易记录</h1>
        <Button variant="primary" onPress={() => setShowForm(true)}>
          添加交易
        </Button>
      </div>

      <div className="flex flex-wrap gap-4">
        <div className="w-full sm:w-48">
          <Select
            placeholder="全部基金"
            selectedKey={selectedFundId || undefined}
            onSelectionChange={(key) => setSelectedFundId(key ? String(key) : '')}
          >
            <Label>筛选基金</Label>
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                <ListBox.Item id="">全部基金</ListBox.Item>
                {funds.map((fund) => (
                  <ListBox.Item key={fund.id} id={String(fund.id)}>
                    {fund.name}
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
        </div>
        <div className="w-full sm:w-48">
          <Select
            placeholder="全部类型"
            selectedKey={selectedType || undefined}
            onSelectionChange={(key) => setSelectedType(key ? String(key) : '')}
          >
            <Label>筛选类型</Label>
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                <ListBox.Item id="">全部类型</ListBox.Item>
                <ListBox.Item id="buy">申购</ListBox.Item>
                <ListBox.Item id="sell">赎回</ListBox.Item>
                <ListBox.Item id="dividend">分红</ListBox.Item>
              </ListBox>
            </Select.Popover>
          </Select>
        </div>
      </div>

      {showForm && (
        <div className="rounded-lg border border-default bg-content1 p-6">
          <h2 className="mb-4 text-lg font-semibold">
            {editingTransaction ? '编辑交易' : '添加交易'}
          </h2>
          <TransactionForm
            funds={funds}
            editingTransaction={editingTransaction}
            onSuccess={handleFormSuccess}
            onCancel={handleFormCancel}
          />
        </div>
      )}

      <Table aria-label="交易记录列表">
        <Table.ScrollContainer>
          <Table.Content aria-label="交易记录数据">
            <Table.Header>
              <Table.Column isRowHeader>日期</Table.Column>
              <Table.Column>基金</Table.Column>
              <Table.Column>类型</Table.Column>
              <Table.Column>金额</Table.Column>
              <Table.Column className="hidden md:table-cell">确认份额</Table.Column>
              <Table.Column className="hidden md:table-cell">确认净值</Table.Column>
              <Table.Column className="hidden lg:table-cell">最新净值</Table.Column>
              <Table.Column className="hidden lg:table-cell">涨跌额</Table.Column>
              <Table.Column className="hidden xl:table-cell">涨跌幅</Table.Column>
              <Table.Column className="hidden xl:table-cell">盈亏</Table.Column>
              <Table.Column className="hidden md:table-cell">手续费</Table.Column>
              <Table.Column>操作</Table.Column>
            </Table.Header>
            <Table.Body
              items={transactions}
              renderEmptyState={() => <EmptyState message="暂无交易记录" />}
            >
              {(item) => {
                const fund = fundMap.get(item.fund_id);
                const currentNav = fund?.nav || 0;
                const changeAmount = currentNav - item.nav;
                const changeRate = item.nav > 0 ? (changeAmount / item.nav) * 100 : 0;
                const profitLoss =
                  item.type === 'buy' && item.shares ? changeAmount * item.shares : 0;

                return (
                  <Table.Row id={item.id}>
                    <Table.Cell>{item.date}</Table.Cell>
                    <Table.Cell>{fund?.name || '基金已删除'}</Table.Cell>
                    <Table.Cell>
                      <span
                        className={`rounded px-2 py-1 text-xs ${
                          item.type === 'buy'
                            ? 'bg-success/20 text-success'
                            : item.type === 'sell'
                              ? 'bg-danger/20 text-danger'
                              : 'bg-warning/20 text-warning'
                        }`}
                      >
                        {item.type === 'buy' ? '申购' : item.type === 'sell' ? '赎回' : '分红'}
                      </span>
                    </Table.Cell>
                    <Table.Cell>{item.amount.toFixed(2)}</Table.Cell>
                    <Table.Cell className="hidden md:table-cell">
                      {item.shares?.toFixed(2) || '-'}
                    </Table.Cell>
                    <Table.Cell className="hidden md:table-cell">{item.nav.toFixed(4)}</Table.Cell>
                    <Table.Cell className="hidden lg:table-cell">
                      {currentNav > 0 ? currentNav.toFixed(4) : '-'}
                    </Table.Cell>
                    <Table.Cell className="hidden lg:table-cell">
                      {currentNav > 0 ? (
                        <span className={changeAmount >= 0 ? 'text-danger' : 'text-success'}>
                          {changeAmount >= 0 ? '+' : ''}
                          {changeAmount.toFixed(4)}
                        </span>
                      ) : (
                        '-'
                      )}
                    </Table.Cell>
                    <Table.Cell className="hidden xl:table-cell">
                      {currentNav > 0 ? (
                        <span className={changeRate >= 0 ? 'text-danger' : 'text-success'}>
                          {changeRate >= 0 ? '+' : ''}
                          {changeRate.toFixed(2)}%
                        </span>
                      ) : (
                        '-'
                      )}
                    </Table.Cell>
                    <Table.Cell className="hidden xl:table-cell">
                      {item.type === 'buy' && item.shares && currentNav > 0 ? (
                        <span className={profitLoss >= 0 ? 'text-danger' : 'text-success'}>
                          {profitLoss >= 0 ? '+' : ''}
                          {profitLoss.toFixed(2)}
                        </span>
                      ) : (
                        '-'
                      )}
                    </Table.Cell>
                    <Table.Cell className="hidden md:table-cell">
                      {item.fee?.toFixed(2) || '-'}
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex gap-2">
                        <Button size="sm" variant="ghost" onPress={() => handleEdit(item)}>
                          编辑
                        </Button>
                        <Button size="sm" variant="ghost" onPress={() => handleDeleteClick(item)}>
                          删除
                        </Button>
                      </div>
                    </Table.Cell>
                  </Table.Row>
                );
              }}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>

      {deletingTransaction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="rounded-lg bg-content1 p-6 shadow-lg">
            <h3 className="mb-2 text-lg font-semibold">确认删除</h3>
            <p className="mb-4 text-default-500">确定要删除这条交易记录吗？此操作不可撤销。</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onPress={() => setDeletingTransaction(null)}>
                取消
              </Button>
              <Button
                variant="primary"
                className="bg-danger text-white"
                onPress={() => handleDelete(deletingTransaction.id)}
              >
                删除
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
