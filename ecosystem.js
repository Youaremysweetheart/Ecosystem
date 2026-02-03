// ============ 全局变量 ============
const canvas = document.getElementById('ecosystem');
const ctx = canvas.getContext('2d');

let tigers = [];      // 老虎数组
let rabbits = [];     // 兔子数组
let trees = [];       // 树木数组
let corpses = [];     // 尸体数组

let timeStep = 0;
let isRunning = false;
let animationId = null;
let simulationSpeed = 3;  // 每秒3步
let lastUpdateTime = 0;

// 追踪系统
let trackedEntity = null;  // 被追踪的实体（可以是老虎或兔子）
let trackedEntityName = ''; // 追踪实体的自定义名称
let isSelectMode = false;  // 是否处于选择模式

// ============ 配置参数 ============
const CONFIG = {
    INITIAL_TIGERS: 3,
    INITIAL_RABBITS: 30,
    INITIAL_TREES: 50,

    MAX_TIGERS: 100,    // 老虎上限从 50 改为 100
    MAX_RABBITS: 500,   // 兔子上限从 200 改为 500
    
    // 老虎属性
    TIGER_HP: 500,
    TIGER_SPEED: 3,
    TIGER_VISION: 200,
    TIGER_ATTACK: 50,
    TIGER_SIZE: 20,
    TIGER_HUNGER_DEATH: 500,  // 500步达到饥饿上限
    TIGER_LIFESPAN: 5000,     // 寿命5000步
    TIGER_ATTACKS_TO_KILL: 6, // 6下杀死兔子
    TIGER_CORPSES_TO_BREED: 3, // 吃3个尸体繁殖
    TIGER_DASH_SPEED: 8,      // 冲刺速度（大幅提升，飞扑效果）
    TIGER_DASH_COOLDOWN: 100, // 冲刺冷却时间（300步）
    TIGER_DASH_DAMAGE: 100,   // 冲刺攻击伤害
    TIGER_HUNGER_THRESHOLD: 0.3, // 饥饿阈值30%（即饥饿值70%时找食物）
    TIGER_HUNGER_DAMAGE: 10,  // 饥饿伤害每步10点
    TIGER_COLLISION_RADIUS: 25, // 碰撞体积半径
    TIGER_MIDLIFE_START: 0.5, // 中年开始（50%寿命）
    TIGER_MIDLIFE_END: 0.55,  // 中年结束（55%寿命）
    TIGER_OLDAGE_START: 0.9,  // 老年开始（90%寿命）
    
    // 兔子属性
    RABBIT_HP: 300,
    RABBIT_SPEED: 2,
    RABBIT_VISION: 250,
    RABBIT_SIZE: 15,
    RABBIT_HUNGER_DEATH: 200, // 200步达到饥饿上限
    RABBIT_LIFESPAN: 8000,    // 寿命8000步
    RABBIT_ATTACK: 0.5,       // 攻击力
    RABBIT_TREES_TO_BREED: 3, // 吃3棵树繁殖
    RABBIT_GROUP_ATTACK: 10,  // 10只以上才攻击
    RABBIT_ALERT_RANGE: 100,  // 警戒范围（判断周围兔子数量）
    RABBIT_HUNGER_DAMAGE: 10, // 饥饿伤害每步10点
    RABBIT_COLLISION_RADIUS: 20, // 碰撞体积半径（围攻时可重叠）
    
    // 战斗机制
    DAMAGED_SPEED_MULTIPLIER: 0.7,  // 被攻击后速度降至70%
    DAMAGED_DURATION: 60,           // 受伤减速持续60帧
    
    // 恢复数值
    HP_FROM_TREE: 10,
    HP_FROM_CORPSE: 30,
    
    // 树木
    TREE_HP: 1,
    TREE_SIZE: 18,
    TREE_REGEN_PER_SECOND: 15,  // 每秒生长10棵
    
    // 尸体
    CORPSE_DECAY_TIME: 500,  // 尸体在500步后消失
};

// ============ 实体类定义 ============

class Tiger {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.hp = CONFIG.TIGER_HP;
        this.maxHp = CONFIG.TIGER_HP;
        this.speed = CONFIG.TIGER_SPEED;
        this.vision = CONFIG.TIGER_VISION;
        this.attack = CONFIG.TIGER_ATTACK;
        this.size = CONFIG.TIGER_SIZE;
        this.target = null;
        this.state = 'hunting';
        this.attackCooldown = 0;
        
        // 新增：饥饿和寿命系统
        this.hungerTimer = 0;           // 饥饿计时器（独立计时，吃东西重置）
        this.age = 0;                    // 年龄/寿命计时器（从出生开始计时，永不重置）
        this.maxHunger = CONFIG.TIGER_HUNGER_DEATH;
        this.maxAge = CONFIG.TIGER_LIFESPAN;
        
        // 新增：繁殖计数器
        this.corpsesEaten = 0;           // 吃掉的尸体数量（达到3个后繁殖，然后重置为0）
        
        // 新增：冲刺系统
        this.isDashing = false;          // 是否正在冲刺
        this.dashCooldown = 0;           // 冲刺冷却
        
        // 新增：受伤系统
        this.damagedTimer = 0;           // 受伤减速计时器
        
        // 新增：特效系统
        this.hitEffectTimer = 0;         // 受击特效计时器
        this.breedEffectTimer = 0;       // 繁殖特效计时器
    }
    
    update() {
        // 年龄增长
        this.age++;
        
        // 饥饿增长
        this.hungerTimer++;
        
        // 饥饿伤害（超过饥饿上限后，每步扣血）
        if (this.hungerTimer > this.maxHunger) {
            this.hp -= CONFIG.TIGER_HUNGER_DAMAGE;
        }
        
        // 冲刺冷却
        if (this.dashCooldown > 0) {
            this.dashCooldown--;
        }
        
        // 受伤减速计时
        if (this.damagedTimer > 0) {
            this.damagedTimer--;
        }
        
        // 特效计时
        if (this.hitEffectTimer > 0) {
            this.hitEffectTimer--;
        }
        if (this.breedEffectTimer > 0) {
            this.breedEffectTimer--;
        }
        
        // 寿命检测
        if (this.age >= this.maxAge) {
            this.die('age');
            return;
        }
        
        // 血量检测（饥饿导致的死亡也通过血量检测）
        if (this.hp <= 0) {
            this.die('damage');
            return;
        }
        
        // 攻击冷却
        if (this.attackCooldown > 0) {
            this.attackCooldown--;
        }
        
        // 正常狩猎模式
        this.chooseStrategy();
        this.move();
        
        // 检查是否需要繁殖（包括中年和老年繁殖）
        this.checkReproduction();
    }
    
    chooseStrategy() {
        // 计算饥饿和血量百分比
        const hungerPercent = this.hungerTimer / this.maxHunger;
        const hpPercent = this.hp / this.maxHp;
        
        // 优先级1：饥饿低于30%（即饥饿值70%）或血量低于70%时，优先找尸体
        if (hungerPercent > (1 - CONFIG.TIGER_HUNGER_THRESHOLD) || hpPercent < 0.7) {
            const nearestCorpse = this.findNearest(corpses);
            if (nearestCorpse) {
                this.target = nearestCorpse;
                this.state = 'eating';
                this.isDashing = false;
                return;
            }
            // 没有尸体，联合其他老虎狩猎（设置为hunting状态，会自动追最近的兔子）
            this.state = 'hunting-desperate'; // 绝望狩猎模式
        }
        
        // 优先级2：总是寻找最近的兔子（不管距离多远）
        const nearestRabbit = this.findNearest(rabbits);
        if (nearestRabbit) {
            this.target = nearestRabbit;
            this.state = 'hunting';
            
            // 判断是否需要冲刺
            const distToRabbit = this.distanceTo(nearestRabbit);
            if (distToRabbit > 100 && distToRabbit < 300 && this.dashCooldown === 0) {
                this.isDashing = true;
                this.dashCooldown = CONFIG.TIGER_DASH_COOLDOWN;
            }
            return;
        }
        
        // 优先级3：如果没有兔子了，找尸体
        const nearestCorpse = this.findNearest(corpses);
        if (nearestCorpse) {
            this.target = nearestCorpse;
            this.state = 'eating';
            this.isDashing = false;
            return;
        }
        
        // 实在没东西吃，随机游荡（但这种情况很少见）
        this.target = null;
        this.state = 'wandering';
        this.isDashing = false;
    }
    
    move() {
        if (this.target) {
            const dx = this.target.x - this.x;
            const dy = this.target.y - this.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance > 10) {
                // 计算当前速度（考虑冲刺和受伤）
                let currentSpeed = this.speed;
                
                // 冲刺加速
                if (this.isDashing) {
                    currentSpeed = CONFIG.TIGER_DASH_SPEED;
                }
                
                // 受伤减速
                if (this.damagedTimer > 0) {
                    currentSpeed *= CONFIG.DAMAGED_SPEED_MULTIPLIER;
                }
                
                // 直线追击目标，不管多远
                this.x += (dx / distance) * currentSpeed;
                this.y += (dy / distance) * currentSpeed;
                
                // 冲刺到达目标附近结束
                if (this.isDashing && distance < 50) {
                    this.isDashing = false;
                }
            } else {
                // 到达目标
                this.consume(this.target);
                this.isDashing = false; // 到达后结束冲刺
            }
        } else {
            // 没有目标时才随机游荡（极少情况）
            this.x += (Math.random() - 0.5) * this.speed * 0.5;
            this.y += (Math.random() - 0.5) * this.speed * 0.5;
        }
        
        // 边界检测
        this.x = Math.max(this.size, Math.min(canvas.width - this.size, this.x));
        this.y = Math.max(this.size, Math.min(canvas.height - this.size, this.y));
    }
    
    consume(target) {
        if (target instanceof Rabbit) {
            // 攻击兔子
            if (this.attackCooldown === 0) {
                let damage;
                
                // 冲刺攻击伤害更高
                if (this.isDashing) {
                    damage = CONFIG.TIGER_DASH_DAMAGE; // 冲刺攻击100点伤害
                    this.isDashing = false; // 冲刺攻击后结束冲刺
                } else {
                    damage = CONFIG.RABBIT_HP / CONFIG.TIGER_ATTACKS_TO_KILL; // 普通攻击50点伤害
                }
                
                target.takeDamage(damage);
                this.attackCooldown = 30; // 30帧冷却
                
                // 如果杀死了兔子，吃掉它
                if (target.hp <= 0) {
                    this.hp = Math.min(this.maxHp, this.hp + CONFIG.HP_FROM_CORPSE);
                    this.hungerTimer = 0; // 重置饥饿
                }
            }
        } else if (corpses.includes(target)) {
            // 吃尸体（一步吃掉）
            this.hp = Math.min(this.maxHp, this.hp + CONFIG.HP_FROM_CORPSE);
            this.hungerTimer = 0; // 重置饥饿
            this.corpsesEaten++;  // 尸体计数+1
            corpses = corpses.filter(c => c !== target);
            this.target = null; // 立即清除目标，寻找下一个
        }
        
        // 对兔子不立即清除target，保持追击
        if (!(target instanceof Rabbit)) {
            this.target = null;
        }
    }
    
    findNearest(entities) {
        let nearest = null;
        let minDist = Infinity;
        
        for (let entity of entities) {
            const dist = this.distanceTo(entity);
            if (dist < minDist) {
                minDist = dist;
                nearest = entity;
            }
        }
        return nearest;
    }
    
    distanceTo(other) {
        const dx = other.x - this.x;
        const dy = other.y - this.y;
        return Math.sqrt(dx * dx + dy * dy);
    }
    
    takeDamage(damage) {
        this.hp -= damage;
        this.damagedTimer = CONFIG.DAMAGED_DURATION; // 触发受伤减速
        this.hitEffectTimer = 20; // 触发受击特效（20帧）
    }
    
    checkReproduction() {
    const agePercent = this.age / this.maxAge;
    
    // 1. 普通繁殖：将 50 改为 CONFIG.MAX_TIGERS
    if (this.corpsesEaten >= CONFIG.TIGER_CORPSES_TO_BREED && tigers.length < CONFIG.MAX_TIGERS) {
        this.reproduce('normal');
        return;
    }
    
    // 2. 中年繁殖：将 50 改为 CONFIG.MAX_TIGERS
    if (agePercent >= CONFIG.TIGER_MIDLIFE_START && agePercent <= CONFIG.TIGER_MIDLIFE_END) {
        if (this.corpsesEaten >= 2 && tigers.length < CONFIG.MAX_TIGERS) {
            this.reproduce('midlife');
            return;
        }
    }
    
    // 3. 老年繁殖：将 50 改为 CONFIG.MAX_TIGERS
    if (agePercent >= CONFIG.TIGER_OLDAGE_START) {
        if (this.corpsesEaten >= 1 && tigers.length < CONFIG.MAX_TIGERS) {
            this.reproduce('oldage');
            return;
        }
    }
}
    
    reproduce(type = 'normal') {
        this.corpsesEaten = 0; // 重置计数器
        this.breedEffectTimer = 30; // 触发繁殖特效（30帧）
        
        let offspring;
        if (type === 'oldage') {
            // 老年繁殖：后代虚弱
            offspring = new Tiger(
                this.x + (Math.random() - 0.5) * 40,
                this.y + (Math.random() - 0.5) * 40
            );
            offspring.maxAge = 3000;  // 寿命减半
            offspring.maxHunger = 300; // 更容易饿
            offspring.hp = 300;        // 血量更低
            offspring.maxHp = 300;
        } else {
            // 普通和中年繁殖：健康后代
            offspring = new Tiger(
                this.x + (Math.random() - 0.5) * 40,
                this.y + (Math.random() - 0.5) * 40
            );
        }
        
        tigers.push(offspring);
    }
    
    die(reason) {
        tigers = tigers.filter(t => t !== this);
        corpses.push({ x: this.x, y: this.y, timer: 0, type: 'tiger' });
    }
    
    draw() {
        // 繁殖特效（蓝色光晕，优先级最高）
        if (this.breedEffectTimer > 0) {
            ctx.shadowColor = '#0088ff';
            ctx.shadowBlur = 30;
        }
        // 追踪高光效果
        else if (trackedEntity === this) {
            ctx.shadowColor = '#00ffff';
            ctx.shadowBlur = 25;
            // 绘制追踪圆环
            ctx.strokeStyle = '#00ffff';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size + 8, 0, Math.PI * 2);
            ctx.stroke();
        } else if (this.isDashing) {
            // 冲刺特效
            ctx.shadowColor = 'orange';
            ctx.shadowBlur = 15;
        }
        
        // 受击特效（emoji变红）
        const originalEmoji = '🐯';
        let displayEmoji = originalEmoji;
        if (this.hitEffectTimer > 0) {
            // 使用红色滤镜效果
            ctx.globalAlpha = 0.7;
            ctx.fillStyle = '#ff0000';
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size + 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1.0;
        }
        
        // 绘制老虎emoji
        ctx.font = `${this.size}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(displayEmoji, this.x, this.y);
        ctx.shadowBlur = 0;
        
        // 血条
        const barWidth = 40;
        const barHeight = 5;
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(this.x - barWidth/2, this.y - 25, barWidth, barHeight);
        ctx.fillStyle = this.hp > 150 ? '#00ff00' : '#ff0000';
        ctx.fillRect(this.x - barWidth/2, this.y - 25, (this.hp / this.maxHp) * barWidth, barHeight);
        
        // 饥饿条
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(this.x - barWidth/2, this.y - 19, barWidth, 3);
        const hungerPercent = Math.max(0, (this.maxHunger - this.hungerTimer) / this.maxHunger);
        ctx.fillStyle = hungerPercent < 0.3 ? '#ff6600' : '#ffaa00';
        ctx.fillRect(this.x - barWidth/2, this.y - 19, hungerPercent * barWidth, 3);
        
        // 如果是追踪对象，显示状态信息
        if (trackedEntity === this) {
            ctx.fillStyle = '#00ffff';
            ctx.font = '12px Arial';
            const displayName = trackedEntityName || '主角';
            ctx.fillText(`[${displayName}] 血:${Math.floor(this.hp)} 饥饿:${this.hungerTimer}/${this.maxHunger}`, this.x, this.y - 35);
        }
    }
}

class Rabbit {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.hp = CONFIG.RABBIT_HP;
        this.maxHp = CONFIG.RABBIT_HP;
        this.speed = CONFIG.RABBIT_SPEED;
        this.vision = CONFIG.RABBIT_VISION;
        this.size = CONFIG.RABBIT_SIZE;
        this.target = null;
        this.state = 'foraging';
        
        // 新增：饥饿和寿命系统
        this.hungerTimer = 0;            // 饥饿计时器（独立计时，吃东西重置）
        this.age = 0;                     // 年龄/寿命计时器（从出生开始计时，永不重置）
        this.maxHunger = CONFIG.RABBIT_HUNGER_DEATH;
        this.maxAge = CONFIG.RABBIT_LIFESPAN;
        
        // 新增：繁殖计数器
        this.treesEaten = 0;             // 吃掉的树木数量（达到3棵后繁殖，然后重置为0）
        
        // 新增：受伤系统
        this.damagedTimer = 0;           // 受伤减速计时器
        
        // 新增：特效系统
        this.hitEffectTimer = 0;         // 受击特效计时器
        this.breedEffectTimer = 0;       // 繁殖特效计时器
    }
    
    update() {
        // 年龄增长
        this.age++;
        
        // 饥饿增长
        this.hungerTimer++;
        
        // 饥饿伤害（超过饥饿上限后，每步扣血）
        if (this.hungerTimer > this.maxHunger) {
            this.hp -= CONFIG.RABBIT_HUNGER_DAMAGE;
        }
        
        // 受伤减速计时
        if (this.damagedTimer > 0) {
            this.damagedTimer--;
        }
        
        // 特效计时
        if (this.hitEffectTimer > 0) {
            this.hitEffectTimer--;
        }
        if (this.breedEffectTimer > 0) {
            this.breedEffectTimer--;
        }
        
        // 寿命检测
        if (this.age >= this.maxAge) {
            this.die('age');
            return;
        }
        
        // 血量检测（饥饿导致的死亡也通过血量检测）
        if (this.hp <= 0) {
            this.die('damage');
            return;
        }
        
        // 优先级判断
        const hungerPercent = this.hungerTimer / this.maxHunger;
        const hpPercent = this.hp / this.maxHp;
        
        // 优先级1：饥饿或血量低于70%时，优先找食物
        if (hungerPercent > 0.7 || hpPercent < 0.7) {
            this.state = 'foraging';
            this.forage();
            
            // 新的繁殖机制：吃3棵树后繁殖
            if (this.treesEaten >= CONFIG.RABBIT_TREES_TO_BREED && rabbits.length < CONFIG.MAX_RABBITS) {
    this.reproduce();
}
            return;
        }
        
        // 优先级2：检测附近的老虎（只有在警戒范围内才做出反应）
        const nearestTiger = this.findNearestTiger();
        const distToTiger = nearestTiger ? this.distanceTo(nearestTiger) : Infinity;
        
        if (nearestTiger && distToTiger < CONFIG.RABBIT_ALERT_RANGE) {
            // 老虎在警戒范围内，统计附近有多少同伴
            const nearbyAllies = this.findNearbyAllies();
            
            if (nearbyAllies.length >= CONFIG.RABBIT_GROUP_ATTACK - 1) {
                // 够10只了，发起围攻！
                this.state = 'attacking';
                this.attackTiger(nearestTiger);
            } else {
                // 人数不够10只，逃跑
                this.state = 'fleeing';
                this.fleeFrom(nearestTiger);
            }
        } else {
            // 老虎不在警戒范围内，正常觅食
            this.state = 'foraging';
            this.forage();
        }
        
        // 新的繁殖机制：吃3棵树后繁殖
        if (this.treesEaten >= CONFIG.RABBIT_TREES_TO_BREED && rabbits.length < CONFIG.MAX_RABBITS) {
    this.reproduce();
}
    }
    
    findNearestTiger() {
        let nearest = null;
        let minDist = Infinity;
        
        for (let tiger of tigers) {
            const dist = this.distanceTo(tiger);
            if (dist < minDist) {
                minDist = dist;
                nearest = tiger;
            }
        }
        return nearest;
    }
    
    findNearbyAllies() {
        return rabbits.filter(r => {
            return r !== this && this.distanceTo(r) < 100;
        });
    }
    
    attackTiger(tiger) {
        const dist = this.distanceTo(tiger);
        
        if (dist > 40) {
            // 靠近老虎
            const dx = tiger.x - this.x;
            const dy = tiger.y - this.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            this.x += (dx / distance) * this.speed;
            this.y += (dy / distance) * this.speed;
        } else {
            // 在攻击范围内，造成伤害
            tiger.takeDamage(CONFIG.RABBIT_ATTACK);
        }
    }
    
    fleeFrom(tiger) {
        const dx = this.x - tiger.x;
        const dy = this.y - tiger.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance > 0) {
            // 计算当前速度（考虑受伤）
            let currentSpeed = this.speed * 1.2; // 逃跑时稍快
            if (this.damagedTimer > 0) {
                currentSpeed *= CONFIG.DAMAGED_SPEED_MULTIPLIER;
            }
            
            this.x += (dx / distance) * currentSpeed;
            this.y += (dy / distance) * currentSpeed;
        }
        
        this.x = Math.max(this.size, Math.min(canvas.width - this.size, this.x));
        this.y = Math.max(this.size, Math.min(canvas.height - this.size, this.y));
    }
    
    forage() {
        // 寻找最近的树（满地图寻找，不管多远）
        const nearestTree = this.findNearest(trees);
        
        if (nearestTree) {
            const dx = nearestTree.x - this.x;
            const dy = nearestTree.y - this.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance > 20) { // 放宽吃树距离到20像素
                // 计算当前速度（考虑受伤）
                let currentSpeed = this.speed;
                if (this.damagedTimer > 0) {
                    currentSpeed *= CONFIG.DAMAGED_SPEED_MULTIPLIER;
                }
                
                this.x += (dx / distance) * currentSpeed;
                this.y += (dy / distance) * currentSpeed;
            } else {
                // 吃树
                this.hp = Math.min(this.maxHp, this.hp + CONFIG.HP_FROM_TREE);
                this.hungerTimer = 0; // 重置饥饿
                this.treesEaten++;    // 树木计数+1
                trees = trees.filter(t => t !== nearestTree);
            }
        } else {
            // 没有树了才随机游荡
            this.x += (Math.random() - 0.5) * this.speed * 0.5;
            this.y += (Math.random() - 0.5) * this.speed * 0.5;
        }
        
        this.x = Math.max(this.size, Math.min(canvas.width - this.size, this.x));
        this.y = Math.max(this.size, Math.min(canvas.height - this.size, this.y));
    }
    
    findNearest(entities) {
        let nearest = null;
        let minDist = Infinity;
        
        for (let entity of entities) {
            const dist = this.distanceTo(entity);
            if (dist < minDist) {
                minDist = dist;
                nearest = entity;
            }
        }
        return nearest;
    }
    
    distanceTo(other) {
        const dx = other.x - this.x;
        const dy = other.y - this.y;
        return Math.sqrt(dx * dx + dy * dy);
    }
    
    takeDamage(damage) {
        this.hp -= damage;
        this.damagedTimer = CONFIG.DAMAGED_DURATION; // 触发受伤减速
        this.hitEffectTimer = 20; // 触发受击特效（20帧）
    }
    
    reproduce() {
        this.treesEaten = 0; // 只重置计数器
        this.breedEffectTimer = 30; // 触发繁殖特效（30帧）
        
        const offspring = new Rabbit(
            this.x + (Math.random() - 0.5) * 40,
            this.y + (Math.random() - 0.5) * 40
        );
        rabbits.push(offspring);
    }
    
    die(reason) {
        rabbits = rabbits.filter(r => r !== this);
        corpses.push({ x: this.x, y: this.y, timer: 0, type: 'rabbit' });
    }
    
    draw() {
        ctx.font = `${this.size}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // 繁殖特效（蓝色光晕，优先级最高）
        if (this.breedEffectTimer > 0) {
            ctx.shadowColor = '#0088ff';
            ctx.shadowBlur = 30;
        }
        // 追踪高光效果
        else if (trackedEntity === this) {
            ctx.shadowColor = '#00ffff';
            ctx.shadowBlur = 25;
            // 绘制追踪圆环
            ctx.strokeStyle = '#00ffff';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size + 5, 0, Math.PI * 2);
            ctx.stroke();
        } else {
            // 根据状态显示不同效果
            if (this.state === 'attacking') {
                ctx.shadowColor = 'red';
                ctx.shadowBlur = 10;
            } else if (this.state === 'fleeing') {
                ctx.shadowColor = 'yellow';
                ctx.shadowBlur = 8;
            }
        }
        
        // 受击特效（emoji变红）
        if (this.hitEffectTimer > 0) {
            ctx.globalAlpha = 0.7;
            ctx.fillStyle = '#ff0000';
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size + 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1.0;
        }
        
        ctx.fillText('🐰', this.x, this.y);
        ctx.shadowBlur = 0;
        
        // 如果在围攻状态，显示重叠数量
        if (this.state === 'attacking') {
            const nearbyAttackers = rabbits.filter(r => {
                if (r.state !== 'attacking') return false;
                const dist = Math.sqrt((r.x - this.x) ** 2 + (r.y - this.y) ** 2);
                return dist < CONFIG.RABBIT_COLLISION_RADIUS;
            });
            
            if (nearbyAttackers.length > 1) {
                ctx.fillStyle = '#ff0000';
                ctx.font = 'bold 14px Arial';
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 3;
                ctx.strokeText(`×${nearbyAttackers.length}`, this.x + 15, this.y - 10);
                ctx.fillText(`×${nearbyAttackers.length}`, this.x + 15, this.y - 10);
            }
        }
        
        // 血条（加大尺寸）
        const barWidth = 35;
        const barHeight = 4;
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(this.x - barWidth/2, this.y - 18, barWidth, barHeight);
        ctx.fillStyle = this.hp > 100 ? '#00ff00' : '#ff0000';
        ctx.fillRect(this.x - barWidth/2, this.y - 18, (this.hp / this.maxHp) * barWidth, barHeight);
        
        // 饥饿条（橙色，加大尺寸）
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(this.x - barWidth/2, this.y - 13, barWidth, 3);
        const hungerPercent = Math.max(0, (this.maxHunger - this.hungerTimer) / this.maxHunger);
        ctx.fillStyle = hungerPercent < 0.3 ? '#ff6600' : '#ffaa00';
        ctx.fillRect(this.x - barWidth/2, this.y - 13, hungerPercent * barWidth, 3);
        
        // 如果是追踪对象，显示状态信息
        if (trackedEntity === this) {
            ctx.fillStyle = '#00ffff';
            ctx.font = '12px Arial';
            const displayName = trackedEntityName || '主角';
            ctx.fillText(`[${displayName}] 血:${Math.floor(this.hp)} 饥饿:${this.hungerTimer}/${this.maxHunger}`, this.x, this.y - 28);
        }
    }
}

class Tree {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.hp = CONFIG.TREE_HP;
        this.size = CONFIG.TREE_SIZE;
    }
    
    draw() {
        ctx.font = `${this.size}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🌳', this.x, this.y);
    }
}

// ============ 初始化函数 ============
function initializeEcosystem() {
    tigers = [];
    rabbits = [];
    trees = [];
    corpses = [];
    timeStep = 0;
    
    // 创建老虎
    for (let i = 0; i < CONFIG.INITIAL_TIGERS; i++) {
        tigers.push(new Tiger(
            Math.random() * canvas.width,
            Math.random() * canvas.height
        ));
    }
    
    // 创建兔子
    for (let i = 0; i < CONFIG.INITIAL_RABBITS; i++) {
        rabbits.push(new Rabbit(
            Math.random() * canvas.width,
            Math.random() * canvas.height
        ));
    }
    
    // 创建树木（限制在安全区域内，避免边缘）
    const SAFE_MARGIN = 50;
    for (let i = 0; i < CONFIG.INITIAL_TREES; i++) {
        trees.push(new Tree(
            SAFE_MARGIN + Math.random() * (canvas.width - 2 * SAFE_MARGIN),
            SAFE_MARGIN + Math.random() * (canvas.height - 2 * SAFE_MARGIN)
        ));
    }
}

// ============ 主循环 ============
function update() {
    timeStep++;
    
    // 更新所有老虎
    for (let tiger of [...tigers]) {
        tiger.update();
    }
    
    // 更新所有兔子
    for (let rabbit of [...rabbits]) {
        rabbit.update();
    }
    
    // 更新尸体
    const decayedCorpses = [];
    corpses = corpses.filter(corpse => {
        corpse.timer++;
        if (corpse.timer >= CONFIG.CORPSE_DECAY_TIME) {
            // 尸体腐烂，记录位置
            decayedCorpses.push({ x: corpse.x, y: corpse.y });
            return false; // 移除尸体
        }
        return true;
    });
    
    // 尸体腐烂后生成10棵树
    for (let decayed of decayedCorpses) {
        const SAFE_MARGIN = 50;
        for (let i = 0; i < 10; i++) {
            // 在尸体周围随机生成树木，但确保在安全区域内
            const offsetX = (Math.random() - 0.5) * 100;
            const offsetY = (Math.random() - 0.5) * 100;
            const newX = Math.max(SAFE_MARGIN, Math.min(canvas.width - SAFE_MARGIN, decayed.x + offsetX));
            const newY = Math.max(SAFE_MARGIN, Math.min(canvas.height - SAFE_MARGIN, decayed.y + offsetY));
            trees.push(new Tree(newX, newY));
        }
    }
    
    // 树木再生（每秒生成5棵，限制在安全区域内）
    if (timeStep % Math.floor(60 / simulationSpeed) === 0) {
        const SAFE_MARGIN = 50;
        for (let i = 0; i < CONFIG.TREE_REGEN_PER_SECOND; i++) {
            trees.push(new Tree(
                SAFE_MARGIN + Math.random() * (canvas.width - 2 * SAFE_MARGIN),
                SAFE_MARGIN + Math.random() * (canvas.height - 2 * SAFE_MARGIN)
            ));
        }
    }
    
    // 检查追踪对象是否还存活
    if (trackedEntity) {
        if (trackedEntity instanceof Tiger && !tigers.includes(trackedEntity)) {
            trackedEntity = null;
        } else if (trackedEntity instanceof Rabbit && !rabbits.includes(trackedEntity)) {
            trackedEntity = null;
        }
    }
    
    // 更新统计
    updateStats();
}

function render() {
    // 清空画布
    ctx.fillStyle = '#f5f5dc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // 绘制树木
    for (let tree of trees) {
        tree.draw();
    }
    
    // 绘制尸体
    for (let corpse of corpses) {
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('💀', corpse.x, corpse.y);
    }
    
    // 绘制兔子
    for (let rabbit of rabbits) {
        rabbit.draw();
    }
    
    // 绘制老虎
    for (let tiger of tigers) {
        tiger.draw();
    }
}

function gameLoop(currentTime) {
    if (!isRunning) {
        animationId = requestAnimationFrame(gameLoop);
        return;
    }
    
    // 基于时间控制更新频率
    const deltaTime = currentTime - lastUpdateTime;
    const updateInterval = 1000 / simulationSpeed; // 根据速度计算间隔
    
    if (deltaTime >= updateInterval) {
        update();
        lastUpdateTime = currentTime;
    }
    
    render();
    animationId = requestAnimationFrame(gameLoop);
}

// ============ 控制函数 ============
function startSimulation() {
    if (!isRunning) {
        isRunning = true;
        lastUpdateTime = performance.now();
        gameLoop(lastUpdateTime);
        document.getElementById('startBtn').textContent = '▶️ 运行中...';
    }
}

function pauseSimulation() {
    isRunning = false;
    document.getElementById('startBtn').textContent = '▶️ 开始模拟';
}

function resetSimulation() {
    pauseSimulation();
    // 重新读取配置
    CONFIG.INITIAL_TIGERS = parseInt(document.getElementById('tigerSlider').value);
    CONFIG.INITIAL_RABBITS = parseInt(document.getElementById('rabbitSlider').value);
    CONFIG.INITIAL_TREES = parseInt(document.getElementById('treeSlider').value);
    
    trackedEntity = null; // 重置追踪
    trackedEntityName = ''; // 重置名称
    initializeEcosystem();
    render();
    document.getElementById('startBtn').textContent = '▶️ 开始模拟';
}

function selectEntity(event) {
    // 只在暂停时才能选择
    if (isRunning) {
        return;
    }
    
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    
    let selectedEntity = null;
    let entityType = '';
    
    // 检查是否点击了老虎
    for (let tiger of tigers) {
        const dist = Math.sqrt((tiger.x - x) ** 2 + (tiger.y - y) ** 2);
        if (dist < tiger.size + 10) {
            selectedEntity = tiger;
            entityType = '老虎';
            break;
        }
    }
    
    // 检查是否点击了兔子
    if (!selectedEntity) {
        for (let rabbit of rabbits) {
            const dist = Math.sqrt((rabbit.x - x) ** 2 + (rabbit.y - y) ** 2);
            if (dist < rabbit.size + 10) {
                selectedEntity = rabbit;
                entityType = '兔子';
                break;
            }
        }
    }
    
    if (selectedEntity) {
        // 弹出命名对话框
        const name = prompt(`🎬 给这只${entityType}起个名字吧！\n\n建议：小白、阿强、勇者、幸存者...`, '主角');
        
        if (name !== null) { // 用户没有取消
            trackedEntity = selectedEntity;
            trackedEntityName = name.trim() || '主角';
            render();
        }
    } else {
        // 没点到任何实体，取消追踪
        trackedEntity = null;
        trackedEntityName = '';
        render();
    }
}

function clearTracking() {
    trackedEntity = null;
    trackedEntityName = '';
    render();
}

function updateStats() {
    document.getElementById('carnivoreCount').textContent = tigers.length;
    document.getElementById('herbivoreCount').textContent = rabbits.length;
    document.getElementById('plantCount').textContent = trees.length;
    document.getElementById('timeStep').textContent = timeStep;
}

function updateSpeed(value) {
    simulationSpeed = parseInt(value);
    document.getElementById('speedValue').textContent = value + '步/秒';
}

function updateSetting(type, value) {
    value = parseInt(value);
    
    switch(type) {
        case 'tiger':
            CONFIG.INITIAL_TIGERS = value;
            document.getElementById('tigerValue').textContent = value;
            break;
        case 'rabbit':
            CONFIG.INITIAL_RABBITS = value;
            document.getElementById('rabbitValue').textContent = value;
            break;
        case 'tree':
            CONFIG.INITIAL_TREES = value;
            document.getElementById('treeValue').textContent = value;
            break;
    }
}

// ============ 启动 ============
initializeEcosystem();
render();
updateStats();

// 添加点击事件监听
canvas.addEventListener('click', selectEntity);
