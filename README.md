**项目结构**

```
lottery-system/
├── package.json
├── server.js
├── data.json          (自动生成，存储持久化数据)
└── public/
    ├── host.html      (大屏主持人页面)
    └── guest.html     (观众参与页面)
```

**初始化项目并安装依赖**

```
# 进入项目目录（例如 E:\Desktop\lottery-system）

npm init -y
npm install express socket.io
```

```
安装依赖并启动：
npm install
node server.js
```

**访问：**

主持人（大屏）：http://localhost/host.html

观众扫码：http://localhost/guest.html（需替换为电脑IP，如 http://192.168.1.100/guest.html）

**操作流程：**

主持人：先自定义一二三等奖奖品名称（在左侧编辑），然后点击按钮切换当前奖项（一等奖/二等奖/三等奖），点击“开始抽奖”即从当前参与者中随机抽一人，并显示在屏幕中央，中奖者自动移出抽奖池。

![image-20260606161652146](C:\Users\Administrator\AppData\Roaming\Typora\typora-user-images\image-20260606161652146.png)

观众：填写姓名加入抽奖池，大屏实时显示人数。中奖后页面会显示祝贺信息。

![image-20260606161738316](C:\Users\Administrator\AppData\Roaming\Typora\typora-user-images\image-20260606161738316.png)

数据持久化：

所有参与者名单、中奖历史、奖项设置都保存在 data.json 文件中。服务重启或页面刷新都不会丢失。

**注意事项**
主持人页面不要刷新，刷新会导致连接断开，需要重新点击“注册”吗？代码中每次连接都会自动调用 register_host，但刷新后页面重新加载，会重新注册，不影响使用（不过需要重新切换奖项等级）。已在页面顶部提示勿刷新。

观众页面刷新不影响抽奖资格（因为姓名已在后端），但会失去实时通知，提示不要刷新。

如需重置所有数据（清空参与者、清空历史），删除 data.json 文件并重启服务即可。