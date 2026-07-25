import { defineStore } from 'pinia';
import { getSystemConfig } from '@/api';

export const useConfigStore = defineStore('config', {
    state: () => ({
        sysName: '在线考试系统',
        logoUrl: 'https://gw.alipayobjects.com/zos/rmsportal/KDpgvguMpGfqaHPjicRK.svg',
        footerText: 'Copyright © 2026 在线考试系统',
        heartbeatIntervalSec: 15, // 默认 15 秒 (SEED-007 / CFG-008)，由后端 /api/config 覆盖
        integrityPollSec: 20, // 默认 20 秒 (IG-APP-004 / IG-CFG-012)，由后端 /api/config 覆盖
        loading: false
    }),
    actions: {
        async fetchConfig() {
            this.loading = true;
            try {
                const res = await getSystemConfig();
                const data = res.data;
                if (data.sysName) this.sysName = data.sysName;
                if (data.logoUrl) this.logoUrl = data.logoUrl;
                if (data.footerText) this.footerText = data.footerText;
                // 非正整数一律回退 15 (CFG-008)
                const hb = Number(data.heartbeatIntervalSec);
                this.heartbeatIntervalSec = Number.isInteger(hb) && hb > 0 ? hb : 15;
                // 非正整数一律回退 20 (IG-CFG-012)
                const poll = Number(data.integrityPollSec);
                this.integrityPollSec = Number.isInteger(poll) && poll > 0 ? poll : 20;
                document.title = this.sysName;
            } catch (e) {
                console.error('Failed to fetch system config', e);
            } finally {
                this.loading = false;
            }
        }
    }
});
