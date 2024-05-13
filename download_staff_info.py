import requests
import json
from imilvus import utility
import datetime


def create_mysql_table(datestamp):
    db_conn = utility.get_connection_mysql()
    cursor = db_conn.cursor()
    statement = f'''
    CREATE TABLE `staffinfo{datestamp}` (
    `userNo` varchar(128) DEFAULT NULL,
    `name` varchar(128) DEFAULT NULL,
    `email` varchar(128) DEFAULT NULL,
    `directlyUnderDeptmentName` varchar(128) DEFAULT NULL,
    `id` varchar(128) DEFAULT NULL,
    `jobLevel` varchar(128) DEFAULT NULL,
    `jobTitle` varchar(128) DEFAULT NULL,
    `mobile` varchar(128) DEFAULT NULL,
    `oneLevelDeptmentName` varchar(128) DEFAULT NULL,
    `position` varchar(128) DEFAULT NULL,
    `superiorId` varchar(128) DEFAULT NULL,
    `superiorName` varchar(128) DEFAULT NULL,
    `superiorWorkCode` varchar(128) DEFAULT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8;
    '''
    cursor.execute(statement)
    db_conn.close()


def drop_mysql_table(datestamp):
    db_conn = utility.get_connection_mysql()
    cursor = db_conn.cursor()
    statement = f'drop table `staffinfo{datestamp}`'
    cursor.execute(statement)
    db_conn.close()


if __name__ == '__main__':
    datestamp = datetime.datetime.now().strftime('%Y%m%d')
    # drop_mysql_table(datestamp)
    create_mysql_table(datestamp)
    # url = "http://portal.catlbattery.com/bpm/ajaxOperation/GetAddressBookUserInfo.jsp?method=default&searchVal=0&pageSize=10000000&pageNumber=1"
    # cookie_str = 'JSESSIONID=abcLoz70aS-EqaR9Su91y; __clusterSessionCookieName=ABE33B78945BE62F3B169621173522FA;ecology_JSessionId=abcLoz70aS-EqaR9Su91y;loginfileweaver=%2Fmain.jsp; loginidweaver=246953;'
    # # 设置 cookie
    # cookies = {"Cookie": cookie_str}
    # response = requests.request(url, cookies=cookies)
    url = "http://portal.catlbattery.com/bpm/ajaxOperation/GetAddressBookUserInfo.jsp?method=default&searchVal=0&pageSize=10&pageNumber=1"
    payload = {}
    headers = {
        'Cookie': 'JSESSIONID=abcaKYRjmiPjC9qLERn8y; __clusterSessionCookieName=6B99CEA97338407EF341C1BA6C0B89A4; ecology_JSessionId=abcaKYRjmiPjC9qLERn8y; ecology_JSessionid=abcaKYRjmiPjC9qLERn8y; languageidweaver=7; loginfileweaver=%2Flogin%2FLogin.jsp%3Flogintype%3D1; loginidweaver=246953; sso_access_token=AT-4226708-KTOFsEVfmtzYzpGkUadQnxLqg3NbyYQXxRc; sso_refresh_token=AT-4226708-KTOFsEVfmtzYzpGkUadQnxLqg3NbyYQXxRc'
    }
    response = requests.request("POST", url, headers=headers, data=payload)
    flag = True
    if response.status_code == 200:
        # 处理响应数据
        obj = json.loads(response.text)
        placeholders = ''
        columns = ''
        insert_statement = ''
        data = []
        db_conn = utility.get_connection_mysql()
        cursor = db_conn.cursor()
        for key in obj.keys():
            info = obj.get(key)
            if flag == True:
                placeholders = ", ".join(["%s"] * len(info.keys()))
                columns = ", ".join(info.keys())
                insert_statement = f"INSERT INTO staffinfo{datestamp} ({columns}) VALUES ({placeholders})"
                flag = False
            data.append(tuple([info[field] for field in info.keys()]))
        cursor.executemany(insert_statement, data)
        db_conn.commit()
    else:
        print(response.text)
        print("请求失败")
