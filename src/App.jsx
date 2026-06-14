import React, { useState, useEffect } from 'react';
import { 
  Plus, Edit2, Trash2, Archive, X, Check, 
  ArrowUp, ArrowDown, Calendar, Phone, User, 
  Briefcase, FileText, Settings, RefreshCw, AlertTriangle, Clock
} from 'lucide-react';

const MACHINES = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8'];

function App() {
  // 視圖狀態：'board' | 'task-form'
  const [view, setView] = useState('board');
  
  // 任務狀態列表
  const [activeTasks, setActiveTasks] = useState([]);
  const [completedTasks, setCompletedTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  // 獨立表單狀態 (新增/編輯)
  const [editingTask, setEditingTask] = useState(null);
  const [company, setCompany] = useState('');
  const [deadline, setDeadline] = useState('');
  const [notes, setNotes] = useState('');
  const [manager, setManager] = useState('');
  const [phone, setPhone] = useState('');
  const [machine, setMachine] = useState('M1');
  const [status, setStatus] = useState('scheduled');

  // 歷史封存 Modal 狀態
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [archiveTasks, setArchiveTasks] = useState([]);
  const [archiveSearch, setArchiveSearch] = useState('');

  // 拖曳狀態
  const [draggedTaskId, setDraggedTaskId] = useState(null);
  const [dragOverMachine, setDragOverMachine] = useState(null); // 'M1' ~ 'M8'
  const [dragOverStatus, setDragOverStatus] = useState(null);   // 'running' | 'scheduled'
  const [draggedOverCardId, setDraggedOverCardId] = useState(null); // 拖曳懸停在特定卡片上

  // 載入任務資料
  const fetchTasks = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/tasks');
      const data = await res.json();
      setActiveTasks(data.active || []);
      setCompletedTasks(data.completed || []);
    } catch (error) {
      console.error('Failed to fetch tasks:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, []);

  // 取得完整歷史封存
  const fetchArchive = async () => {
    try {
      const res = await fetch('/api/tasks/archive');
      const data = await res.json();
      setArchiveTasks(data || []);
    } catch (error) {
      console.error('Failed to fetch archive:', error);
    }
  };

  // 切換至新增任務頁面
  const handleGoToAddTask = () => {
    setEditingTask(null);
    setCompany('');
    // 預設 deadline 設為明天的此時
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setMinutes(tomorrow.getMinutes() - tomorrow.getTimezoneOffset());
    setDeadline(tomorrow.toISOString().slice(0, 16));
    setNotes('');
    setManager('');
    setPhone('');
    setMachine('M1');
    setStatus('scheduled');
    setView('task-form');
  };

  // 切換至編輯任務頁面
  const handleGoToEditTask = (task) => {
    setEditingTask(task);
    setCompany(task.company);
    setDeadline(task.deadline);
    setNotes(task.notes || '');
    setManager(task.manager);
    setPhone(task.phone);
    setMachine(task.machine);
    setStatus(task.status);
    setView('task-form');
  };

  // 取消編輯，返回看板
  const handleCancelForm = () => {
    setView('board');
    setEditingTask(null);
  };

  // 儲存任務 (新增或修改)
  const handleSaveTask = async (e) => {
    e.preventDefault();
    if (!company.trim() || !deadline || !manager.trim() || !phone.trim()) {
      alert('請填寫所有必填欄位 (公司名稱、截止日期、負責人、電話)！');
      return;
    }

    const payload = { company, deadline, notes, manager, phone, machine, status };
    
    try {
      let res;
      if (editingTask) {
        // 修改模式
        res = await fetch(`/api/tasks/${editingTask.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } else {
        // 新增模式
        res = await fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }

      if (res.ok) {
        await fetchTasks();
        setView('board');
        setEditingTask(null);
      } else {
        const errorData = await res.json();
        alert(`儲存失敗: ${errorData.error || '未知錯誤'}`);
      }
    } catch (error) {
      console.error('Failed to save task:', error);
      alert('連線失敗，請確認後端服務已啟動。');
    }
  };

  // 刪除任務
  const handleDeleteTask = async (id) => {
    if (!window.confirm('確定要永久刪除此任務嗎？資料庫中的資料將被清除。')) return;
    try {
      const res = await fetch(`/api/tasks/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        await fetchTasks();
        if (view === 'task-form') {
          setView('board');
          setEditingTask(null);
        }
        if (isArchiveOpen) {
          fetchArchive();
        }
      } else {
        alert('刪除失敗');
      }
    } catch (error) {
      console.error('Failed to delete task:', error);
    }
  };

  // 快速切換狀態 (例如點擊「完成」)
  const handleQuickStatusChange = async (task, newStatus) => {
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...task,
          status: newStatus
        })
      });
      if (res.ok) {
        await fetchTasks();
        if (isArchiveOpen) {
          fetchArchive();
        }
      }
    } catch (error) {
      console.error('Failed to change task status:', error);
    }
  };

  // 手動調序：上移
  const handleMoveUp = async (task, index, machineTasks) => {
    if (index === 0) return; // 已經是最上方
    const prevTask = machineTasks[index - 1];
    
    // 將當前任務的 ID 與前一個的 ID 排列順序發送給後端
    const orderedIds = machineTasks.map(t => t.id);
    // 對調 index 和 index-1
    const temp = orderedIds[index];
    orderedIds[index] = orderedIds[index - 1];
    orderedIds[index - 1] = temp;

    try {
      const res = await fetch('/api/tasks/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machine: task.machine,
          orderedIds
        })
      });
      if (res.ok) {
        await fetchTasks();
      }
    } catch (error) {
      console.error('Failed to move up:', error);
    }
  };

  // 手動調序：下移
  const handleMoveDown = async (task, index, machineTasks) => {
    if (index === machineTasks.length - 1) return; // 已經是最下方
    const orderedIds = machineTasks.map(t => t.id);
    // 對調 index 和 index+1
    const temp = orderedIds[index];
    orderedIds[index] = orderedIds[index + 1];
    orderedIds[index + 1] = temp;

    try {
      const res = await fetch('/api/tasks/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machine: task.machine,
          orderedIds
        })
      });
      if (res.ok) {
        await fetchTasks();
      }
    } catch (error) {
      console.error('Failed to move down:', error);
    }
  };

  // --- HTML5 Drag & Drop ---
  const handleDragStart = (e, task) => {
    setDraggedTaskId(task.id);
    e.dataTransfer.setData('text/plain', task.id.toString());
    e.currentTarget.classList.add('dragging');
  };

  const handleDragEnd = (e) => {
    e.currentTarget.classList.remove('dragging');
    setDraggedTaskId(null);
    setDragOverMachine(null);
    setDragOverStatus(null);
    setDraggedOverCardId(null);
  };

  const handleDragOver = (e, machine, status) => {
    e.preventDefault();
    setDragOverMachine(machine);
    setDragOverStatus(status);
  };

  const handleDragEnterCard = (e, cardId) => {
    e.preventDefault();
    if (cardId !== draggedTaskId) {
      setDraggedOverCardId(cardId);
    }
  };

  const handleDrop = async (e, targetMachine, targetStatus) => {
    e.preventDefault();
    const taskIdStr = e.dataTransfer.getData('text/plain') || draggedTaskId;
    if (!taskIdStr) return;

    const taskId = parseInt(taskIdStr, 10);
    const task = activeTasks.find(t => t.id === taskId);
    if (!task) return;

    // 清除高亮
    setDragOverMachine(null);
    setDragOverStatus(null);
    setDraggedOverCardId(null);

    // 判斷是否需要變更機器或狀態
    const machineChanged = task.machine !== targetMachine;
    const statusChanged = task.status !== targetStatus;

    if (machineChanged || statusChanged) {
      // 跨機器或跨狀態移動
      try {
        const res = await fetch(`/api/tasks/${task.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...task,
            machine: targetMachine,
            status: targetStatus
          })
        });
        if (res.ok) {
          // 如果是排程中，且拖曳有指定懸停在特定卡片上，我們需要在後端完成搬移後再做一次本機的重排
          if (targetStatus === 'scheduled' && draggedOverCardId) {
            // 先重新獲取最新狀態，再進行重新排列
            const freshRes = await fetch('/api/tasks');
            const freshData = await freshRes.json();
            const freshActive = freshData.active || [];
            
            // 找出該機器目前所有的 scheduled 任務 (包含剛剛移入的那個)
            const targetMachineScheduled = freshActive.filter(
              t => t.machine === targetMachine && t.status === 'scheduled'
            );
            
            // 將移入的卡片放到懸停卡片的位置
            const currentIdx = targetMachineScheduled.findIndex(t => t.id === taskId);
            const targetIdx = targetMachineScheduled.findIndex(t => t.id === draggedOverCardId);
            
            if (currentIdx !== -1 && targetIdx !== -1) {
              const orderedIds = targetMachineScheduled.map(t => t.id);
              // 拔出 current，插入到 target 的位置
              const [movedId] = orderedIds.splice(currentIdx, 1);
              orderedIds.splice(targetIdx, 0, movedId);
              
              // 發送重排請求
              await fetch('/api/tasks/reorder', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  machine: targetMachine,
                  orderedIds
                })
              });
            }
          }
          await fetchTasks();
        }
      } catch (error) {
        console.error('Failed to drop task:', error);
      }
    } else if (targetStatus === 'scheduled' && draggedOverCardId && draggedOverCardId !== taskId) {
      // 同機器、同在排程中，但拖曳到了不同的卡片上（重新調序）
      const targetMachineScheduled = activeTasks.filter(
        t => t.machine === targetMachine && t.status === 'scheduled'
      );
      const currentIdx = targetMachineScheduled.findIndex(t => t.id === taskId);
      const targetIdx = targetMachineScheduled.findIndex(t => t.id === draggedOverCardId);

      if (currentIdx !== -1 && targetIdx !== -1) {
        const orderedIds = targetMachineScheduled.map(t => t.id);
        const [movedId] = orderedIds.splice(currentIdx, 1);
        orderedIds.splice(targetIdx, 0, movedId);

        try {
          const res = await fetch('/api/tasks/reorder', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              machine: targetMachine,
              orderedIds
            })
          });
          if (res.ok) {
            await fetchTasks();
          }
        } catch (error) {
          console.error('Failed to reorder via drag drop:', error);
        }
      }
    }
  };

  // --- 格式化與統計輔助 ---
  const formatDateTime = (isoString) => {
    if (!isoString) return '';
    const date = new Date(isoString);
    return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  };

  // 判斷截止日期是否過期或緊急 (24小時之內)
  const getDeadlineStatus = (isoString) => {
    if (!isoString) return { isUrgent: false, isOverdue: false };
    const now = new Date();
    const target = new Date(isoString);
    const diffMs = target.getTime() - now.getTime();
    
    if (diffMs < 0) {
      return { isUrgent: true, isOverdue: true };
    }
    const diffHours = diffMs / (1000 * 60 * 60);
    return { isUrgent: diffHours <= 24, isOverdue: false };
  };

  // 計算全域統計
  const getGlobalStats = () => {
    const running = activeTasks.filter(t => t.status === 'running').length;
    const scheduled = activeTasks.filter(t => t.status === 'scheduled').length;
    const completed = completedTasks.length; // 暫用 list 長度
    
    // 計算今日截止數
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const todayDeadlineCount = activeTasks.filter(t => t.deadline && t.deadline.slice(0, 10) === todayStr).length;

    return { running, scheduled, completed, todayDeadlineCount };
  };

  const stats = getGlobalStats();

  // 啟動歷史 Modal
  const handleOpenArchive = async () => {
    await fetchArchive();
    setIsArchiveOpen(true);
  };

  // 歷史庫篩選
  const filteredArchive = archiveTasks.filter(task => {
    const query = archiveSearch.toLowerCase();
    return (
      task.company.toLowerCase().includes(query) ||
      task.manager.toLowerCase().includes(query) ||
      task.machine.toLowerCase().includes(query) ||
      (task.notes && task.notes.toLowerCase().includes(query))
    );
  });

  return (
    <>
      {/* 玻璃背景光圈 */}
      <div className="bg-glow-container">
        <div className="glow-circle glow-1"></div>
        <div className="glow-circle glow-2"></div>
        <div className="glow-circle glow-3"></div>
      </div>

      {/* 頂部 Header */}
      <header className="board-header">
        <div className="board-title-section">
          <h1>
            <Settings size={28} style={{ color: 'var(--secondary)', filter: 'drop-shadow(0 0 8px var(--secondary-glow))' }} />
            生產線機器排程系統
            <span style={{ fontSize: '1.1rem', color: 'var(--secondary)', fontWeight: 'normal', marginLeft: '0.75rem' }}>
              Machine Task Flow Board
            </span>
          </h1>
          <p>以直觀的看板配置管理 8 臺機器生產線，支援拖曳調度與順位序號重排。</p>
        </div>
        <div className="board-actions">
          {view === 'board' ? (
            <>
              <button className="btn btn-primary" onClick={handleGoToAddTask}>
                <Plus size={18} style={{ strokeWidth: 2.5 }} /> 新增任務
              </button>
              <button className="btn" onClick={handleOpenArchive}>
                <Archive size={18} style={{ color: 'var(--primary)' }} /> 歷史任務庫
              </button>
              <button className="btn" onClick={fetchTasks} title="同步更新">
                <RefreshCw size={16} />
              </button>
            </>
          ) : (
            <button className="btn" onClick={handleCancelForm}>
              返回排程看板
            </button>
          )}
        </div>
      </header>

      {/* 統計數值橫幅 (僅在看板檢視下顯示) */}
      {view === 'board' && (
        <section className="stats-banner">
          <div className="stat-card running-stat">
            <div className="stat-info">
              <h3>進行中任務</h3>
              <p>{stats.running} 臺</p>
            </div>
            <div className="stat-icon">
              <Clock size={20} />
            </div>
          </div>
          <div className="stat-card scheduled-stat">
            <div className="stat-info">
              <h3>排程中隊列</h3>
              <p>{stats.scheduled} 筆</p>
            </div>
            <div className="stat-icon">
              <Briefcase size={20} />
            </div>
          </div>
          <div className="stat-card completed-stat">
            <div className="stat-info">
              <h3>今日截止項目</h3>
              <p style={{ color: stats.todayDeadlineCount > 0 ? '#fbbf24' : '#fff' }}>
                {stats.todayDeadlineCount} 筆
              </p>
            </div>
            <div className="stat-icon">
              <AlertTriangle size={20} />
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-info">
              <h3>最近完成 (封存)</h3>
              <p>{stats.completed} 筆</p>
            </div>
            <div className="stat-icon">
              <Check size={20} style={{ color: 'var(--success)' }} />
            </div>
          </div>
        </section>
      )}

      {/* ---------------- 看板視圖 ---------------- */}
      {view === 'board' && (
        <div className="board-wrapper">
          <div className="board-columns">
            {MACHINES.map((mach) => {
              // 篩選出該機器的任務
              const machineAllTasks = activeTasks.filter(t => t.machine === mach);
              const runningTask = machineAllTasks.find(t => t.status === 'running');
              const scheduledTasks = machineAllTasks
                .filter(t => t.status === 'scheduled')
                .sort((a, b) => a.sequence - b.sequence);

              return (
                <div key={mach} className="machine-column">
                  <div className="machine-header">
                    <div className="machine-title">
                      <span>{mach}</span>
                    </div>
                    <div className="machine-stats">
                      {runningTask ? '運作中' : '閒置'} • {scheduledTasks.length} 待排程
                    </div>
                  </div>

                  {/* 1. 進行中 (Running) 區塊 */}
                  <div className="section-title section-title-running">
                    <Clock size={12} /> 進行中
                  </div>
                  <div 
                    className={`running-container ${dragOverMachine === mach && dragOverStatus === 'running' ? 'drag-over' : ''}`}
                    onDragOver={(e) => handleDragOver(e, mach, 'running')}
                    onDrop={(e) => handleDrop(e, mach, 'running')}
                  >
                    {runningTask ? (
                      <div 
                        className="task-card running"
                        draggable
                        onDragStart={(e) => handleDragStart(e, runningTask)}
                        onDragEnd={handleDragEnd}
                      >
                        <div className="task-actions-menu">
                          <button className="task-action-btn" onClick={() => handleQuickStatusChange(runningTask, 'completed')} title="完成任務">
                            <Check size={13} style={{ color: 'var(--success)' }} />
                          </button>
                          <button className="task-action-btn" onClick={() => handleGoToEditTask(runningTask)} title="編輯">
                            <Edit2 size={13} />
                          </button>
                          <button className="task-action-btn delete" onClick={() => handleDeleteTask(runningTask.id)} title="刪除">
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <div className="task-card-header">
                          <div className="company-title">{runningTask.company}</div>
                        </div>
                        <div className="task-card-body">
                          {runningTask.notes && <p className="task-card-notes">{runningTask.notes}</p>}
                        </div>
                        <div className="task-card-footer">
                          <span className="manager-info">
                            <User size={11} /> {runningTask.manager}
                          </span>
                          {(() => {
                            const dlStatus = getDeadlineStatus(runningTask.deadline);
                            return (
                              <span className={`deadline-info ${dlStatus.isUrgent ? 'urgent' : ''}`}>
                                <Calendar size={11} /> 
                                {dlStatus.isOverdue ? '已逾期' : runningTask.deadline.replace('T', ' ')}
                              </span>
                            );
                          })()}
                        </div>
                      </div>
                    ) : (
                      <div className="empty-state">
                        <Clock size={16} />
                        <span>無進行中任務<br/>(可拖曳至此啟動)</span>
                      </div>
                    )}
                  </div>

                  {/* 2. 排程中 (Scheduled) 區塊 */}
                  <div className="section-title section-title-scheduled">
                    <Briefcase size={12} /> 排程清單
                  </div>
                  <div 
                    className={`scheduled-container ${dragOverMachine === mach && dragOverStatus === 'scheduled' ? 'drag-over' : ''}`}
                    onDragOver={(e) => handleDragOver(e, mach, 'scheduled')}
                    onDrop={(e) => handleDrop(e, mach, 'scheduled')}
                  >
                    {scheduledTasks.length === 0 ? (
                      <div className="empty-state" style={{ height: '250px' }}>
                        <Briefcase size={16} />
                        <span>無排程任務<br/>(可將任務拖至此排序)</span>
                      </div>
                    ) : (
                      scheduledTasks.map((task, idx) => {
                        const dlStatus = getDeadlineStatus(task.deadline);
                        return (
                          <div 
                            key={task.id}
                            className={`task-card ${draggedOverCardId === task.id ? 'drag-over-card' : ''}`}
                            draggable
                            onDragStart={(e) => handleDragStart(e, task)}
                            onDragEnd={handleDragEnd}
                            onDragEnter={(e) => handleDragEnterCard(e, task.id)}
                          >
                            {/* 排程序號顯示 */}
                            <div className="sequence-badge">
                              {idx + 1}
                            </div>

                            <div className="task-actions-menu">
                              <button className="task-action-btn" onClick={() => handleQuickStatusChange(task, 'running')} title="設為進行中">
                                <Clock size={13} style={{ color: 'var(--secondary)' }} />
                              </button>
                              <button className="task-action-btn" onClick={() => handleGoToEditTask(task)} title="編輯">
                                <Edit2 size={13} />
                              </button>
                              <button className="task-action-btn delete" onClick={() => handleDeleteTask(task.id)} title="刪除">
                                <Trash2 size={13} />
                              </button>
                            </div>

                            <div className="task-card-header">
                              <div className="company-title">{task.company}</div>
                            </div>
                            
                            <div className="task-card-body">
                              {task.notes && <p className="task-card-notes">{task.notes}</p>}
                            </div>

                            <div className="task-card-footer">
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                <span className="manager-info">
                                  <User size={11} /> {task.manager}
                                </span>
                                <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.7rem' }}>
                                  <Phone size={10} /> {task.phone}
                                </span>
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.2rem' }}>
                                <span className={`deadline-info ${dlStatus.isUrgent ? 'urgent' : ''}`}>
                                  <Calendar size={11} /> 
                                  {dlStatus.isOverdue ? '已逾期' : task.deadline.split('T')[0]}
                                </span>
                                {/* 上移/下移調序按鈕 */}
                                <div className="order-controls">
                                  <button 
                                    className="order-btn" 
                                    onClick={() => handleMoveUp(task, idx, scheduledTasks)}
                                    disabled={idx === 0}
                                    style={{ opacity: idx === 0 ? 0.25 : 1 }}
                                    title="上移順位"
                                  >
                                    <ArrowUp size={12} />
                                  </button>
                                  <button 
                                    className="order-btn" 
                                    onClick={() => handleMoveDown(task, idx, scheduledTasks)}
                                    disabled={idx === scheduledTasks.length - 1}
                                    style={{ opacity: idx === scheduledTasks.length - 1 ? 0.25 : 1 }}
                                    title="下移順位"
                                  >
                                    <ArrowDown size={12} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------------- 獨立新增/編輯任務頁面 (SPA 路由) ---------------- */}
      {view === 'task-form' && (
        <section className="form-page-container">
          <form className="form-card" onSubmit={handleSaveTask}>
            <div className="form-header">
              <FileText size={24} style={{ color: 'var(--secondary)' }} />
              <h2>{editingTask ? '編輯生產任務資訊' : '排入新生產任務'}</h2>
            </div>

            <div className="form-grid">
              {/* 公司名稱 */}
              <div className="form-group">
                <label className="form-label">公司名稱 <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="請輸入公司名稱..." 
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  required
                />
              </div>

              {/* 截止日期 */}
              <div className="form-group">
                <label className="form-label">截止日期 (Deadline) <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input 
                  type="datetime-local" 
                  className="form-input" 
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  required
                />
              </div>

              {/* 負責人 */}
              <div className="form-group">
                <label className="form-label">負責人 <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="生產項目負責人..." 
                  value={manager}
                  onChange={(e) => setManager(e.target.value)}
                  required
                />
              </div>

              {/* 聯絡電話 */}
              <div className="form-group">
                <label className="form-label">聯絡電話 (緊急聯絡) <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="聯絡電話或分機號碼..." 
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              </div>

              {/* 分配機器編號 */}
              <div className="form-group full-width">
                <label className="form-label">指定生產機器</label>
                <div className="machine-selector-grid">
                  {MACHINES.map(m => (
                    <button 
                      key={m}
                      type="button"
                      className={`machine-select-btn ${machine === m ? 'active' : ''}`}
                      onClick={() => setMachine(m)}
                    >
                      {m} 機器
                    </button>
                  ))}
                </div>
              </div>

              {/* 任務狀態 */}
              <div className="form-group full-width">
                <label className="form-label">任務初始狀態</label>
                <div className="status-selector">
                  <button 
                    type="button"
                    className={`status-select-btn ${status === 'running' ? 'active running' : ''}`}
                    onClick={() => setStatus('running')}
                  >
                    <Clock size={16} /> 進行中 (Running)
                  </button>
                  <button 
                    type="button"
                    className={`status-select-btn ${status === 'scheduled' ? 'active scheduled' : ''}`}
                    onClick={() => setStatus('scheduled')}
                  >
                    <Briefcase size={16} /> 排程中 (Scheduled)
                  </button>
                  {editingTask && (
                    <button 
                      type="button"
                      className={`status-select-btn ${status === 'completed' ? 'active completed' : ''}`}
                      onClick={() => setStatus('completed')}
                    >
                      <Check size={16} /> 已完成 (Completed)
                    </button>
                  )}
                </div>
              </div>

              {/* 備註資訊 */}
              <div className="form-group full-width">
                <label className="form-label">備註與生產細項資訊</label>
                <textarea 
                  className="form-textarea" 
                  placeholder="請輸入特殊備註、產品規格、製程需求等說明資訊..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="form-actions">
              <div>
                {editingTask && (
                  <button 
                    type="button" 
                    className="btn btn-danger" 
                    onClick={() => handleDeleteTask(editingTask.id)}
                  >
                    <Trash2 size={16} /> 刪除任務
                  </button>
                )}
              </div>
              <div className="form-right-actions">
                <button type="button" className="btn" onClick={handleCancelForm}>
                  取消返回
                </button>
                <button type="submit" className="btn btn-primary">
                  <Check size={16} /> 儲存任務資料
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* ---------------- 歷史任務庫 Modal ---------------- */}
      {isArchiveOpen && (
        <div className="modal-overlay" onClick={() => setIsArchiveOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={() => setIsArchiveOpen(false)}>
              <X size={20} />
            </button>
            <h2 className="modal-title">
              <Archive size={22} style={{ color: 'var(--primary)' }} />
              生產任務歷史封存庫
            </h2>
            
            <div className="modal-search">
              <Search size={18} style={{ color: 'var(--text-muted)' }} />
              <input 
                type="text" 
                placeholder="搜尋公司、負責人、機器或備註資訊..."
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
              />
            </div>

            <div className="archive-list">
              {filteredArchive.length === 0 ? (
                <div className="empty-state" style={{ height: '300px' }}>
                  <Archive size={28} />
                  <span>歷史封存庫中尚無符合此搜尋條件的任務</span>
                </div>
              ) : (
                filteredArchive.map(task => (
                  <div key={task.id} className="archive-item">
                    <div className="archive-item-info">
                      <h4>{task.company}</h4>
                      <p>
                        機器: <strong style={{ color: 'var(--secondary)' }}>{task.machine}</strong> | 
                        負責人: {task.manager} | 
                        完成時間: {formatDateTime(task.updated_at)}
                      </p>
                      {task.notes && (
                        <p style={{ fontStyle: 'italic', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                          備註: {task.notes}
                        </p>
                      )}
                    </div>
                    <div className="archive-item-actions">
                      <button 
                        className="btn" 
                        style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                        onClick={() => handleQuickStatusChange(task, 'scheduled')}
                        title="退回排程中"
                      >
                        退回排程
                      </button>
                      <button 
                        className="btn btn-danger" 
                        style={{ padding: '0.4rem', borderRadius: '6px' }}
                        onClick={() => handleDeleteTask(task.id)}
                        title="永久刪除"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setIsArchiveOpen(false)}>
                關閉面板
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// 簡單的 Lucide Search 圖標（因為沒有引入，手動做一個 SVG 或是用簡便的方式）
function Search({ size = 16, ...props }) {
  return (
    <svg 
      xmlns="http://www.w3.org/2000/svg" 
      width={size} 
      height={size} 
      viewBox="0 0 24 24" 
      fill="none" 
      stroke="currentColor" 
      strokeWidth="2" 
      strokeLinecap="round" 
      strokeLinejoin="round" 
      {...props}
    >
      <circle cx="11" cy="11" r="8"></circle>
      <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
    </svg>
  );
}

export default App;
