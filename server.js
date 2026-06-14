import express from 'express';
import cors from 'cors';
import { dbQuery } from './database.js';

const app = express();
const PORT = process.env.PORT || 5001;

app.use(cors());
app.use(express.json());

// 輔助函式：全量重新對某台機器的「排程中」任務進行序號重編 (從 1 開始連續遞增)
async function reorderMachineScheduled(machine) {
  try {
    const tasks = await dbQuery.all(
      "SELECT id FROM tasks WHERE machine = ? AND status = 'scheduled' ORDER BY sequence ASC, updated_at DESC"
    );
    for (let i = 0; i < tasks.length; i++) {
      await dbQuery.run("UPDATE tasks SET sequence = ? WHERE id = ?", [i + 1, tasks[i].id]);
    }
  } catch (error) {
    console.error(`Failed to reorder scheduled tasks for ${machine}:`, error);
  }
}

// 1. 獲取排程看板任務列表 (進行中與排程中，以及最近 10 筆已完成任務)
app.get('/api/tasks', async (req, res) => {
  try {
    // 獲取所有未完成任務 (狀態不為 completed)
    const activeTasks = await dbQuery.all(
      "SELECT * FROM tasks WHERE status != 'completed' ORDER BY machine ASC, sequence ASC, updated_at DESC"
    );
    
    // 獲取最近 10 筆已完成任務
    const completedTasks = await dbQuery.all(
      "SELECT * FROM tasks WHERE status = 'completed' ORDER BY updated_at DESC LIMIT 10"
    );
    
    res.json({
      active: activeTasks,
      completed: completedTasks
    });
  } catch (error) {
    console.error('Error fetching tasks:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 2. 獲取所有已完成任務 (歷史封存)
app.get('/api/tasks/archive', async (req, res) => {
  try {
    const archiveTasks = await dbQuery.all(
      "SELECT * FROM tasks WHERE status = 'completed' ORDER BY updated_at DESC"
    );
    res.json(archiveTasks);
  } catch (error) {
    console.error('Error fetching archived tasks:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 3. 新增任務
app.post('/api/tasks', async (req, res) => {
  console.log('POST body received:', req.body);
  const { company, deadline, notes, manager, phone, machine, status } = req.body;

  if (!company || !deadline || !manager || !phone || !machine || !status) {
    return res.status(400).json({ error: 'Company, deadline, manager, phone, machine, and status are required' });
  }
  
  try {
    let sequence = 0;
    if (status === 'scheduled') {
      // 獲取該機器當前排程中任務的最大序號
      const row = await dbQuery.get(
        "SELECT MAX(sequence) as maxSeq FROM tasks WHERE machine = ? AND status = 'scheduled'",
        [machine]
      );
      sequence = (row && row.maxSeq ? row.maxSeq : 0) + 1;
    }
    
    const result = await dbQuery.run(
      `INSERT INTO tasks (company, deadline, notes, manager, phone, machine, status, sequence, updated_at) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))`,
      [company, deadline, notes || '', manager, phone, machine, status, sequence]
    );
    
    // 確保序號重整
    if (status === 'scheduled') {
      await reorderMachineScheduled(machine);
    }
    
    const newTask = await dbQuery.get("SELECT * FROM tasks WHERE id = ?", [result.id]);
    res.status(201).json(newTask);
  } catch (error) {
    console.error('Error creating task:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 4. 更新任務 (包括公司、截止日期、負責人、電話、備註、機器、狀態)
app.put('/api/tasks/:id', async (req, res) => {
  const { id } = req.params;
  const { company, deadline, notes, manager, phone, machine, status } = req.body;
  
  if (!company || !deadline || !manager || !phone || !machine || !status) {
    return res.status(400).json({ error: 'Company, deadline, manager, phone, machine, and status are required' });
  }
  
  try {
    // 查詢舊的機器與狀態，以便重整
    const oldTask = await dbQuery.get("SELECT machine, status FROM tasks WHERE id = ?", [id]);
    if (!oldTask) {
      return res.status(404).json({ error: 'Task not found' });
    }
    
    const machineChanged = oldTask.machine !== machine;
    const statusChanged = oldTask.status !== status;
    
    let targetSeq = 0;
    if (status === 'scheduled') {
      if (machineChanged || statusChanged) {
        // 如果搬到新機器或改變狀態，排入新隊列尾端
        const row = await dbQuery.get(
          "SELECT MAX(sequence) as maxSeq FROM tasks WHERE machine = ? AND status = 'scheduled'",
          [machine]
        );
        targetSeq = (row && row.maxSeq ? row.maxSeq : 0) + 1;
      } else {
        // 如果沒變，維持原 sequence
        const currentTask = await dbQuery.get("SELECT sequence FROM tasks WHERE id = ?", [id]);
        targetSeq = currentTask ? currentTask.sequence : 1;
      }
    }
    
    const result = await dbQuery.run(
      `UPDATE tasks SET 
        company = ?, 
        deadline = ?, 
        notes = ?, 
        manager = ?, 
        phone = ?, 
        machine = ?, 
        status = ?, 
        sequence = ?,
        updated_at = datetime('now', 'localtime') 
       WHERE id = ?`,
      [company, deadline, notes || '', manager, phone, machine, status, targetSeq, id]
    );
    
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }
    
    // 重整舊機器與新機器的排程序號
    if (machineChanged || statusChanged) {
      if (oldTask.status === 'scheduled') {
        await reorderMachineScheduled(oldTask.machine);
      }
      if (status === 'scheduled') {
        await reorderMachineScheduled(machine);
      }
    }
    
    const updatedTask = await dbQuery.get("SELECT * FROM tasks WHERE id = ?", [id]);
    res.json(updatedTask);
  } catch (error) {
    console.error('Error updating task:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 5. 批次重新排序某台機器的排程順序
app.put('/api/tasks/reorder', async (req, res) => {
  const { machine, orderedIds } = req.body;
  if (!machine || !Array.isArray(orderedIds)) {
    return res.status(400).json({ error: 'Machine and orderedIds (array) are required' });
  }
  
  try {
    // 依序更新每個任務的順序
    for (let i = 0; i < orderedIds.length; i++) {
      await dbQuery.run(
        "UPDATE tasks SET sequence = ? WHERE id = ? AND machine = ?",
        [i + 1, orderedIds[i], machine]
      );
    }
    
    // 安全起見，執行一次重編
    await reorderMachineScheduled(machine);
    
    res.json({ message: 'Order updated successfully' });
  } catch (error) {
    console.error('Error reordering tasks:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 6. 刪除任務
app.delete('/api/tasks/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const task = await dbQuery.get("SELECT machine, status FROM tasks WHERE id = ?", [id]);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }
    
    const result = await dbQuery.run("DELETE FROM tasks WHERE id = ?", [id]);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }
    
    // 重新排列受影響機器的排程序號
    if (task.status === 'scheduled') {
      await reorderMachineScheduled(task.machine);
    }
    
    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.error('Error deleting task:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
