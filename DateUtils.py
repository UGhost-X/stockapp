# -- coding:UTF-8 --
from dateutil import parser
import time
from dateutil import relativedelta


class DateUtils:
    @staticmethod
    def str_to_date(date_str):
        """
        将字符串转换为日期对象
        :param date_str: 日期字符串
        :return: datetime 对象
        """
        try:
            date = parser.parse(date_str)
            return date
        except ValueError as e:
            print(f"日期格式错误：{date_str}")
            return None

    @staticmethod
    def date_to_str(date, format="%Y-%m-%d"):
        """
        将日期对象转换为字符串
        :param date: datetime 对象
        :param format: 日期格式，默认为 "%Y-%m-%d"
        :return: 日期字符串
        """
        try:
            date_str = date.strftime(format)
            return date_str
        except AttributeError as e:
            print(f"日期格式错误：{date}")
            return None

    @staticmethod
    def formateDateString(date_str, out_format="%Y-%m-%d"):
        """
        将字符串转换为指定格式的日期字符串
        :param date_str: 日期字符串
        :param out_format: 输出日期格式，默认为 "%Y-%m-%d"
        :return: 日期字符串
        """
        date = DateUtils.str_to_date(date_str)
        date_str = DateUtils.date_to_str(date, out_format)
        return date_str

    @staticmethod
    def timestamp_to_str(timestamp, format="%Y-%m-%d %H:%M:%S"):
        """
        将时间戳转换为日期字符串
        :param timestamp: 时间戳
        :param format: 日期格式，默认为 "%Y-%m-%d %H:%M:%S"
        :return: 日期字符串
        """
        try:
            date_str = time.strftime(format, time.localtime(timestamp))
            return date_str
        except ValueError as e:
            print(f"时间戳格式错误：{timestamp}")
            return None

    @staticmethod
    def add_time(date_str, years=0, months=0, days=0, hours=0, minutes=0, seconds=0, format="%Y-%m-%d"):
        """
        给指定日期增加一定的时间
        :param date_str: 日期字符串
        :param years: 增加的年数，默认为0
        :param months: 增加的月数，默认为0
        :param days: 增加的天数，默认为0
        :param hours: 增加的小时数，默认为0
        :param minutes: 增加的分钟数，默认为0
        :param seconds: 增加的秒数，默认为0
        :param format: 日期格式，默认为 "%Y-%m-%d"
        :return: 增加后的日期字符串
        """
        date = DateUtils.str_to_date(date_str)
        if date:
            date += relativedelta.relativedelta(years=years, months=months, days=days, hours=hours, minutes=minutes,
                                                seconds=seconds)
            date_str = DateUtils.date_to_str(date, format)
            return date_str
        else:
            return None

    @staticmethod
    def date_diff(start, end, unit='day'):
        """
        计算两个日期之间的差值
        :param start: 日期字符串1
        :param end: 日期字符串2
        :param unit: 时间单位，默认为 'day'，可选值为 'year'、'month'、'day'、'hour'、'minute'、'second'
        :return: 日期差值
        """
        date1 = DateUtils.str_to_date(start)
        date2 = DateUtils.str_to_date(end)
        if unit == 'year':
            diff = relativedelta.relativedelta(date2, date1).years
        elif unit == 'month':
            diff = relativedelta.relativedelta(date2, date1).months
        elif unit == 'day':
            diff = (date2 - date1).days
        elif unit == 'hour':
            diff = (date2 - date1).total_seconds() // 3600
        elif unit == 'minute':
            diff = (date2 - date1).total_seconds() // 60
        elif unit == 'second':
            diff = (date2 - date1).total_seconds()
        else:
            print(f"不支持的时间单位：{unit}")
            return None
        return diff

if __name__ == '__main__':
    print(DateUtils.add_time('20230408', years=5))
