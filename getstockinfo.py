# -- coding:UTF-8 --
import sys
import pymysql as dataSource
from dbutils.pooled_db import PooledDB
import requests
import threading
import time
import json
from DateUtils import DateUtils as dtu
from DateUtils import DateUtils as dateu
from concurrent.futures import ThreadPoolExecutor


class DataUtils:
    lock = threading.Lock()

    @staticmethod
    def getConnection():
        return dataSource.connect(host='127.0.0.1', user="root", password="Sxq599635"
                                  , port=3306, db="stockdata", charset="utf8")

    # 根据上证指数的日K来获取
    @staticmethod
    def getLastTradeDay():
        url = 'http://74.push2his.eastmoney.com/api/qt/stock/kline/get?secid=1.000001' \
              '&fields1=f1&fields2=f51&klt=101&fqt=1&end=20500101&lmt=1&_=1680701281413'
        # 发送请求
        response = requests.get(url)
        data = json.loads(response.text)
        return data['data']['klines'][0]

    @staticmethod
    def getDailyTradeData():
        # 生成时间戳
        timestamp = str(int(time.time() * 1000))

        # 使用实时数据来获取每日个股数据
        url = "http://94.push2.eastmoney.com/api/qt/clist/get?pn=1&pz=99999&po=1&np=1&ut=bd1d9ddb04089700cf9c27f6f7426281" \
              "&fltt=2&invt=2&wbp2u=|0|0|0|web&fid=f3&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048" \
              "&fields=f12,f17,f2,f15,f16,f5,f3,f18,f4,f7,f6&_=" + timestamp
        # 发送请求
        response = requests.get(url)
        data = json.loads(response.text)
        items = data["data"]["diff"]
        tradeDate = dtu.formateDateString(DataUtils.getLastTradeDay(), '%Y%m%d')
        # 构建数据列表
        data_list = []
        # 获取数据库链接
        connection = DataUtils.getConnection()
        cursor = connection.cursor()
        for item in items:
            stock_code = item["f12"]
            if stock_code.startswith("6"):
                stock_code += ".SH"
            else:
                stock_code += ".SZ"
            open_price = item["f17"]
            if not isinstance(open_price, float) \
                    or not (stock_code.startswith("60") or stock_code.startswith("00")):
                continue
            close_price = item["f2"]
            high_price = item["f15"]
            low_price = item["f16"]
            volume = item["f5"]
            change_price = item["f4"]
            pct_chg = item["f3"]
            max_pct_chg = item["f7"]
            amount = item["f6"]
            data_list.append((stock_code, open_price, close_price, high_price, low_price, volume
                              , change_price, tradeDate, pct_chg, max_pct_chg, amount))
        print(data_list)
        # # 批量插入数据
        # sql = "INSERT IGNORE INTO StockTradeInfo (stockCode, open, close, high, low, vol, changePrice, tradeDate,pct_chg,max_pct_chg,amount) " \
        #       "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"
        # cursor.executemany(sql, data_list)
        # # 提交数据并关闭连接
        # connection.commit()
        # cursor.close()
        # connection.close()

    @staticmethod
    def getBasicStockInfo():
        url = "http://70.push2.eastmoney.com/api/qt/clist/get?pn=1&pz=99999&po=1&np=1&fltt=2&invt=2&fid=f3" \
              "&fs=m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048&_=1680702959503&fields=f12,f14"
        # 发送请求
        response = requests.get(url)
        data = json.loads(response.text)
        items = data["data"]["diff"]
        # 构建数据列表
        data_list = []
        # 获取数据库链接
        connection = DataUtils.getConnection()
        cursor = connection.cursor()
        for item in items:
            if not (item["f12"].startswith("60") or item["f12"].startswith("00")):
                continue
            stockCode = item["f12"] + '.SZ' if item["f12"].startswith('00') else item["f12"] + '.SH'
            stockName = item["f14"]
            data_list.append((stockCode, stockName))
        sql = "INSERT INTO StockBasicInfo(stockCode,stockName) VALUES(%s,%s)"
        cursor.executemany(sql, data_list)
        # 提交数据并关闭连接
        connection.commit()
        cursor.close()
        connection.close()

    @staticmethod
    def getHisStockDate(stockCode):
        if not isinstance(stockCode, str):
            stockCode = str(stockCode)
        stockCodeQuery = "0." + stockCode if stockCode.startswith("00") else "1." + stockCode
        url = "http://push2his.eastmoney.com/api/qt/stock/kline/get?fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13" \
              "&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&beg=0&end=20500101" \
              "&rtntype=6&secid=" + stockCodeQuery + "&klt=101&fqt=1"
        # 发送请求
        response = requests.get(url)
        data = json.loads(response.text)
        items = data["data"]["klines"]

        formatCode = stockCode + '.SZ' if stockCode.startswith('00') else stockCode + '.SH'

        data_list = []
        # 获取数据库链接
        connection = DataUtils.getConnection()
        cursor = connection.cursor()
        for item in items:
            try:
                item = item.split(",")
                tradeDate = dtu.formateDateString(item[0], '%Y%m%d')
                open = float(item[1])
                close = float(item[2])
                high = float(item[3])
                low = float(item[4])
                vol = float(item[5])
                amount = float(item[6])
                max_pct_chg = float(item[7])
                pct_chg = float(item[8])
                changeprice = float(item[9])
                data_list.append(
                    (formatCode, tradeDate, open, close, high, low, vol, amount, max_pct_chg, pct_chg, changeprice))
            except ValueError:
                continue
        # 使用锁，用于多线程环境
        with DataUtils.lock:
            # 批量插入数据
            sql = "INSERT INTO StockTradeInfo (stockCode,tradeDate, open, close, high, low, vol, amount, max_pct_chg, pct_chg, changeprice) " \
                  "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s,%s, %s)"
            cursor.executemany(sql, data_list)
            print(threading.current_thread().name + "-处理股票->" + formatCode + " 已完成")
            # 提交数据并关闭连接
            connection.commit()
            cursor.close()
            connection.close()

    @staticmethod
    def getAllHisStockData():
        # 获取数据库连接
        connection = DataUtils.getConnection()
        cursor = connection.cursor()
        # 查询所有股票代码
        sql = "SELECT stockCode FROM StockBasicInfo"
        cursor.execute(sql)
        result = cursor.fetchall()
        # 关闭游标
        cursor.close()
        connection.close()
        # 创建线程池
        executor = ThreadPoolExecutor(max_workers=15)
        # 循环调用 getHisStockDate() 函数
        for row in result:
            stockCode = row[0].split(".")[0]
            # 将函数提交给线程池
            executor.submit(DataUtils.getHisStockDate, stockCode)

    @staticmethod
    def getDataTask(start_date="20210101", end_date=None):
        connection = DataSourcePool().getConnection()
        cursor = connection.cursor()
        startTimeForGetData = time.time()
        sql = """
            SELECT * FROM StockTradeInfo A 
            WHERE A.tradeDate BETWEEN %s AND %s 
            AND A.stockCode != '000670.SZ' 
        """
        cursor.execute(sql, (start_date, end_date))
        data = cursor.fetchall()
        endTimeForGetData = time.time()
        print("获取数据耗时:  {0} s ".format(endTimeForGetData - startTimeForGetData))
        cursor.close()
        connection.close()
        return data

    @staticmethod
    def getData(end_date, start_date="20230101", num_threads=4):
        end_date = dateu.formateDateString(end_date, '%Y%m%d')
        start_date = dateu.formateDateString(start_date, '%Y%m%d')
        startTimeForGetData = time.time()
        result = []
        delta = (dateu.date_diff(start_date, end_date)) // num_threads
        with ThreadPoolExecutor(max_workers=num_threads) as executor:
            for i in range(num_threads):
                start = dateu.add_time(start_date, days=delta * i, format='%Y%m%d')
                end = dateu.add_time(start_date, days=delta * (i + 1),
                                     format='%Y%m%d') if i < num_threads - 1 else end_date
                future = executor.submit(DataUtils.getDataTask, start, end)
                result.append(future)
        data = []
        for r in result:
            data.extend(r.result())
        endTimeForGetData = time.time()
        print("获取数据耗时:  {0} s ".format(endTimeForGetData - startTimeForGetData))
        print(len(data))
        return data


class DataSourcePool:
    __instance = None
    lock = threading.Lock()

    def __new__(cls, *args, **kwargs):
        with cls.lock:
            if not cls.__instance:
                cls.__instance = super().__new__(cls)
        return cls.__instance

    def __init__(self, host="127.0.0.1", user="root", password="Sxq599635", database="stockdata"):
        if not hasattr(self, "pool"):
            self.pool = PooledDB(
                creator=dataSource,
                maxconnections=5,
                mincached=2,
                maxcached=5,
                host=host,
                user=user,
                password=password,
                database=database
            )

    def getConnection(self):
        return self.pool.connection()


if __name__ == '__main__':
    # DataUtils.getAllHisStockData()
    # DataUtils.getBasicStockInfo()
    # DataUtils.getData(end_date='20230408')
    DataUtils.getDailyTradeData()
