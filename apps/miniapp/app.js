App({
  globalData: { token: "", identity: null, epoch: 0 },
  endSession() {
    this.globalData.epoch++;
    this.globalData.token = "";
    this.globalData.identity = null;
  },
});
