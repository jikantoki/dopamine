import { defineStore } from 'pinia'

/** 画面下部に出す通知（Web / Android 共通） */
export const useUiStore = defineStore('ui', {
  state: () => ({
    snackbar: false,
    snackbarText: '',
    snackbarColor: undefined as string | undefined,
  }),
  actions: {
    notify(text: string, color?: 'error' | 'success') {
      this.snackbar = false
      this.snackbarText = text
      this.snackbarColor = color
      // 連続で呼ばれても再表示されるように一拍おく
      setTimeout(() => {
        this.snackbar = true
      }, 30)
    },
  },
})
