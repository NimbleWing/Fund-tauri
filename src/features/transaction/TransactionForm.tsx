import { Button, Spinner, TextField, Label, Select, ListBox } from '@heroui/react';
import { useEffect, useState } from 'react';

import { transactionApi, fundApi, type Transaction, type Fund, type FundListItem } from '@/api';
import { showSuccess, showError, showWarning } from '@/utils/toast';

interface TransactionFormProps {
  funds: Fund[];
  editingTransaction?: Transaction | null;
  onSuccess: (tx: Transaction) => void;
  onCancel: () => void;
}

interface FormErrors {
  fund?: string;
  amount?: string;
  nav?: string;
  fee?: string;
  shares?: string;
  date?: string;
}

export function TransactionForm({
  funds: localFunds,
  editingTransaction,
  onSuccess,
  onCancel,
}: TransactionFormProps) {
  const [selectedFund, setSelectedFund] = useState<Fund | null>(() => {
    if (editingTransaction) {
      return localFunds.find((f) => f.id === editingTransaction.fund_id) || null;
    }
    return null;
  });
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchResults, setSearchResults] = useState<FundListItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [type, setType] = useState(editingTransaction?.type || 'buy');
  const [amount, setAmount] = useState(editingTransaction?.amount.toString() || '');
  const [shares, setShares] = useState(editingTransaction?.shares?.toString() || '');
  const [nav, setNav] = useState(editingTransaction?.nav.toString() || '');
  const [fee, setFee] = useState(editingTransaction?.fee?.toString() || '');
  const [date, setDate] = useState(
    editingTransaction?.date || new Date().toISOString().split('T')[0]
  );
  const [note, setNote] = useState(editingTransaction?.note || '');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    if (!selectedFund) {
      newErrors.fund = '请选择基金';
    }

    const amountNum = parseFloat(amount);
    if (!amount || isNaN(amountNum) || amountNum <= 0) {
      newErrors.amount = '请输入有效金额（大于0）';
    }

    const navNum = parseFloat(nav);
    if (!nav || isNaN(navNum) || navNum <= 0) {
      newErrors.nav = '请输入有效净值（大于0）';
    }

    if (fee) {
      const feeNum = parseFloat(fee);
      if (isNaN(feeNum) || feeNum < 0) {
        newErrors.fee = '手续费不能为负数';
      }
    }

    if (type === 'sell' && !shares) {
      newErrors.shares = '卖出时必须输入份额';
    }

    if (!date) {
      newErrors.date = '请选择日期';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSearch = async () => {
    if (!searchKeyword.trim()) return;
    setSearching(true);
    try {
      const results = await fundApi.searchFunds(searchKeyword);
      setSearchResults(results);
    } catch (error) {
      console.error('Search failed:', error);
      showError('搜索失败，请稍后重试');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectLocalFund = (fund: Fund) => {
    setSelectedFund(fund);
    if (fund.nav) {
      setNav(fund.nav.toString());
    }
    setSearchResults([]);
    setSearchKeyword('');
  };

  const handleSelectAndAddFund = async (item: FundListItem) => {
    try {
      const fund = await fundApi.addFund({
        code: item.code,
        name: item.name,
        type: item.type,
      });
      setSelectedFund(fund);
      setSearchResults([]);
      setSearchKeyword('');
      showSuccess(`已添加 ${fund.name}`);
    } catch (error) {
      console.error('Add fund failed:', error);
      showError('添加基金失败，请稍后重试');
    }
  };

  // 当基金和日期都填好后，自动查询该日期的净值
  useEffect(() => {
    if (!selectedFund?.code || !date) return;
    if (editingTransaction) return;

    const fetchNavByDate = async () => {
      try {
        const navValue = await fundApi.getNavByDate(selectedFund.code, date);
        if (navValue !== null) {
          setNav(navValue.toString());
        }
      } catch (error) {
        console.error('Failed to fetch nav by date:', error);
      }
    };

    fetchNavByDate();
  }, [selectedFund?.code, date, editingTransaction]);

  // 当金额、净值、手续费变化时，自动计算确认份额
  useEffect(() => {
    if (!amount || !nav) return;
    if (editingTransaction) return;

    const amountNum = parseFloat(amount);
    const navNum = parseFloat(nav);
    const feeNum = fee ? parseFloat(fee) : 0;

    if (isNaN(amountNum) || isNaN(navNum) || navNum <= 0) return;

    const calculatedShares = (amountNum - feeNum) / navNum;
    if (calculatedShares > 0) {
      setShares(calculatedShares.toFixed(2));
    }
  }, [amount, nav, fee, editingTransaction]);

  const handleSubmit = async () => {
    if (!validateForm()) {
      showWarning('请检查表单输入');
      return;
    }

    setSubmitting(true);
    try {
      const input = {
        fund_id: selectedFund!.id,
        type,
        amount: parseFloat(amount),
        shares: shares ? parseFloat(shares) : undefined,
        nav: parseFloat(nav),
        fee: fee ? parseFloat(fee) : undefined,
        date,
        note: note || undefined,
      };

      let tx: Transaction;
      if (editingTransaction) {
        tx = await transactionApi.updateTransaction(editingTransaction.id, input);
        showSuccess('交易记录已更新');
      } else {
        tx = await transactionApi.addTransaction(input);
        showSuccess('交易记录已添加');
      }
      onSuccess(tx);
    } catch (error) {
      console.error('Submit transaction failed:', error);
      showError('提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {Object.keys(errors).length > 0 && (
        <div className="rounded-lg border border-danger bg-danger/10 p-3">
          <ul className="list-disc list-inside text-danger text-sm">
            {Object.values(errors).map((error, index) => (
              <li key={index}>{error}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="col-span-1 md:col-span-2 lg:col-span-3">
          <TextField>
            <Label>选择基金</Label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="输入基金代码或名称搜索"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="flex-1"
              />
              <Button variant="ghost" onPress={handleSearch} isDisabled={searching}>
                {searching ? <Spinner size="sm" /> : '搜索'}
              </Button>
            </div>
          </TextField>

          {selectedFund && (
            <div className="mt-2 rounded-lg border border-primary bg-primary/10 p-3">
              <p className="font-medium">已选择: {selectedFund.name}</p>
              <p className="text-sm text-default-500">代码: {selectedFund.code}</p>
            </div>
          )}

          {searchResults.length > 0 && (
            <div className="mt-2 rounded-lg border border-default bg-content2 max-h-48 overflow-y-auto">
              {searchResults.map((item) => (
                <div
                  key={item.code}
                  className="flex items-center justify-between border-b border-default p-3 last:border-b-0 hover:bg-default-100"
                >
                  <div>
                    <p className="font-medium">{item.name}</p>
                    <p className="text-sm text-default-500">
                      {item.code} · {item.type}
                    </p>
                  </div>
                  <Button size="sm" variant="primary" onPress={() => handleSelectAndAddFund(item)}>
                    选择
                  </Button>
                </div>
              ))}
            </div>
          )}

          {!selectedFund && searchResults.length === 0 && localFunds.length > 0 && (
            <div className="mt-2 rounded-lg border border-default bg-content2 max-h-48 overflow-y-auto">
              <p className="p-2 text-sm text-default-500">已有基金:</p>
              {localFunds.map((fund) => (
                <div
                  key={fund.id}
                  className="flex items-center justify-between border-b border-default p-3 last:border-b-0 hover:bg-default-100 cursor-pointer"
                  onClick={() => handleSelectLocalFund(fund)}
                >
                  <div>
                    <p className="font-medium">{fund.name}</p>
                    <p className="text-sm text-default-500">{fund.code}</p>
                  </div>
                  <Button size="sm" variant="ghost">
                    选择
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <Select
          placeholder="选择类型"
          selectedKey={type}
          onSelectionChange={(key) => setType(key ? String(key) : 'buy')}
        >
          <Label>类型</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              <ListBox.Item id="buy">申购</ListBox.Item>
              <ListBox.Item id="sell">赎回</ListBox.Item>
              <ListBox.Item id="dividend">分红</ListBox.Item>
            </ListBox>
          </Select.Popover>
        </Select>

        <TextField>
          <Label>金额</Label>
          <input
            type="number"
            placeholder="交易金额"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </TextField>

        <TextField>
          <Label>确认份额</Label>
          <input
            type="number"
            step="0.01"
            placeholder="交易份额"
            value={shares}
            onChange={(e) => setShares(e.target.value)}
          />
        </TextField>

        <TextField>
          <Label>确认净值</Label>
          <input
            type="number"
            step="0.0001"
            placeholder="交易时净值"
            value={nav}
            onChange={(e) => setNav(e.target.value)}
          />
        </TextField>

        <TextField>
          <Label>手续费</Label>
          <input
            type="number"
            step="0.01"
            placeholder="手续费（可选）"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
          />
        </TextField>

        <TextField>
          <Label>日期</Label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </TextField>

        <TextField>
          <Label>备注</Label>
          <input
            type="text"
            placeholder="备注（可选）"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </TextField>

        <div className="flex items-end gap-2">
          <Button variant="primary" onPress={handleSubmit} isDisabled={submitting || !selectedFund}>
            {submitting ? <Spinner size="sm" /> : editingTransaction ? '保存' : '提交'}
          </Button>
          <Button variant="ghost" onPress={onCancel}>
            取消
          </Button>
        </div>
      </div>
    </div>
  );
}
