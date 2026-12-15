package com.codemangesystem.git_process.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.codemangesystem.git_process.model.database.Files;
import com.codemangesystem.git_process.model.database.Method;
import com.codemangesystem.git_process.model.database.PersonalINFO;
import com.codemangesystem.git_process.model.database.Project;
import com.codemangesystem.git_process.model.dto.MethodStructureDTO;
import com.codemangesystem.git_process.repository.DiffInfoRepository;
import com.codemangesystem.git_process.repository.DiffInfoRepository.MethodDiffCount;
import com.codemangesystem.git_process.repository.FileRepository;
import com.codemangesystem.git_process.repository.PersonalRepository;
import com.codemangesystem.git_process.repository.ProjectRepository;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

@Slf4j
class DataBaseServiceTest {

  private ProjectRepository projectRepository;
  private PersonalRepository personalRepository;
  private DataBaseService dataBaseService;
  private DiffInfoRepository diffInfoRepository;
  private FileRepository fileRepository;

  @BeforeEach
  void setUp() {
    personalRepository = Mockito.mock(PersonalRepository.class);
    projectRepository = Mockito.mock(ProjectRepository.class);
    diffInfoRepository = Mockito.mock(DiffInfoRepository.class);
    fileRepository = Mockito.mock(FileRepository.class);
    dataBaseService = new DataBaseService(projectRepository, personalRepository, diffInfoRepository, fileRepository);
  }

  @Nested
  class getUserProjects {

    @Test
    @DisplayName("測試 getUserProjects")
    void getUserProjectsTest() {
      final int TIME = 5;
      // 設定 Repository 回傳資料
      List<Long> exceptProjectId = new ArrayList<>();
      for (Long i = 0L; i < TIME; i++) {
        exceptProjectId.add(i);
        Mockito.when(projectRepository.findProjectNameByProjectId(i)).thenReturn("Name" + i);
      }
      Mockito.when(personalRepository.findProjectIdByUserId(1L)).thenReturn(exceptProjectId);

      // 呼叫 DataBaseService
      List<String> except = dataBaseService.getUserProjects("1");

      // 確認
      log.info("getUserProjectsTest():");
      for (int i = 0; i < TIME; i++) {
        log.info("Except: {}, Actual: {}", "Name" + i, except.get(i));
        assertEquals("Name" + i, except.get(i));
      }
    }
  }

  @Nested
  class getProjectByProjectName {

    @Test
    @DisplayName("測試 getProjectByProjectName 有該 projectName")
    void getProjectByProjectName_have_projectName_Test() {
      // 設定要傳入的資料
      String projectName = "test";

      // 模擬預期結果
      Project except = Project.builder()
          .projectName(projectName)
          .build();
      Mockito.when(projectRepository.findByProjectName("test"))
          .thenReturn(Optional.ofNullable(except));

      // 確定
      Project actual = dataBaseService.getProjectByProjectName(projectName);
      log.info("getProjectByProjectNameTest(): Except: {}, Actual: {}", except, actual);
      assertEquals(except, actual);
    }

    @Test
    @DisplayName("測試 getProjectByProjectName 沒該 projectName")
    void getProjectByProjectName_no_projectName_Test() {
      // 設定要傳入的資料
      String projectName = "test";

      // 模擬預期結果
      Project except = null;
      Mockito.when(projectRepository.findByProjectName("test"))
          .thenReturn(Optional.empty());

      // 確定
      Project actual = dataBaseService.getProjectByProjectName(projectName);
      log.info("no projectName Except: {}, Actual: {}", except, actual);
      assertNull(actual);
    }
  }

  @Nested
  class deleteDataByProjectName {

    @Test
    @DisplayName("測試 deleteDataByProjectName() 沒有找到對應的 PersonalInfo")
    void deleteDataByProjectName_no_personalINFO_Test() {
      // 設定要傳入的資料
      String projectName = "test";
      String userId = "1";

      // 模擬預期結果
      Mockito.when(
              personalRepository.findProjectByUserIdAndProjectName(projectName, Long.parseLong(userId)))
          .thenReturn(Optional.empty());

      // 確定
      String actual = dataBaseService.deleteDataByProjectName(projectName, userId);
      PersonalINFO personalINFO = null;
      assertEquals("No personalINFO found to delete", actual);

      // 確定沒有執行到後面的程式碼
      Mockito.verify(personalRepository, Mockito.times(0)).delete(personalINFO);
      Mockito.verify(personalRepository, Mockito.times(0)).findProjectIdByProjectName(projectName);
    }

    @Test
    @DisplayName("測試 deleteDataByProjectName() 有該 PersonalINFO, userIds 是 empty")
    void deleteDataByProjectName_PersonalINFO_userIdsEmpty_Test() {
      // 設定要傳入的資料
      String projectName = "test";
      String userId = "1";

      // 模擬預期結果
      Project project = Project.builder()
          .projectName("test")
          .build();
      PersonalINFO personalINFO = PersonalINFO.builder()
          .project(project)
          .build();
      Mockito.when(
              personalRepository.findProjectByUserIdAndProjectName(projectName, Long.parseLong(userId)))
          .thenReturn(Optional.ofNullable(personalINFO));

      List<Long> list = new ArrayList<>();
      Mockito.when(personalRepository.findProjectIdByProjectName(projectName))
          .thenReturn(list);

      // 忽略 delete 操作
      Mockito.doNothing().when(projectRepository).delete(project);

      // 確定
      String actual = dataBaseService.deleteDataByProjectName(projectName, userId);
      assertEquals("Success delete", actual);

      // 確定是否有執行到後面的程式碼
      Mockito.verify(personalRepository, Mockito.times(1)).delete(personalINFO);
      Mockito.verify(personalRepository, Mockito.times(1)).findProjectIdByProjectName(projectName);
      Mockito.verify(projectRepository, Mockito.times(1)).delete(project);
    }

    @Test
    @DisplayName("測試 deleteDataByProjectName() 有該 PersonalINFO, userIds 也還有存在的")
    void deleteDataByProjectName_PersonalINFO_userIdsHave_Test() {
      // 設定要傳入的資料
      String projectName = "test";
      String userId = "1";

      // 模擬預期結果
      Project project = Project.builder()
          .projectId(1L)
          .projectName("test")
          .headRevstr("XXXXXXXX")
          .build();
      PersonalINFO personalINFO = PersonalINFO.builder()
          .project(project)
          .build();

      Mockito.when(
              personalRepository.findProjectByUserIdAndProjectName(projectName, Long.parseLong(userId)))
          .thenReturn(Optional.ofNullable(personalINFO));

      List<Long> list = new ArrayList<>();
      list.add(2L);
      Mockito.when(personalRepository.findProjectIdByProjectName(projectName))
          .thenReturn(list);

      // 確定
      String actual = dataBaseService.deleteDataByProjectName(projectName, userId);
      assertEquals("Success delete", actual);

      // 確定是否有執行到後面的程式碼
      Mockito.verify(personalRepository, Mockito.times(1)).delete(personalINFO);
      Mockito.verify(personalRepository, Mockito.times(1)).findProjectIdByProjectName(projectName);
      Mockito.verify(projectRepository, Mockito.times(0)).delete(project);
    }

    @Test
    @DisplayName("測試 deleteDataByProjectName() 刪除資料夾時拋出 IOException")
    void deleteDataByProjectName_PersonalINFO_IOException_Test() throws IOException {
      // 設定要傳入的資料
      String projectName = "test";
      String userId = "1";

      // 將 dataBaseService 轉換為 spy ，因為這邊需要模擬相同 class 的拋出情況
      DataBaseService spyService = Mockito.spy(dataBaseService);

      // 模擬預期結果
      Project project = Project.builder()
          .projectName("test")
          .build();
      PersonalINFO personalINFO = PersonalINFO.builder()
          .project(project)
          .build();
      Mockito.when(
              personalRepository.findProjectByUserIdAndProjectName(projectName, Long.parseLong(userId)))
          .thenReturn(Optional.ofNullable(personalINFO));

      List<Long> list = new ArrayList<>();
      Mockito.when(personalRepository.findProjectIdByProjectName(projectName))
          .thenReturn(list);

      // deleteGitRepository 拋出例外
      Mockito.doThrow(IOException.class).when(spyService)
          .deleteGitRepository(Mockito.anyString());

      // 確定
      String actual = spyService.deleteDataByProjectName(projectName, userId);
      assertEquals("Failed delete", actual);

      // 確定是否有執行到後面的程式碼
      Mockito.verify(personalRepository, Mockito.times(1)).delete(personalINFO);
      Mockito.verify(personalRepository, Mockito.times(1)).findProjectIdByProjectName(projectName);
      Mockito.verify(projectRepository, Mockito.times(1)).delete(project);
    }
  }

  @Nested
  class getHeadRevstr {

    @Test
    @DisplayName("測試 getHeadRevstr()")
    void getHeadRevstrTest() {
      // 傳入資料
      String projectName = "test";

      // 模擬預期結果
      Mockito.when(projectRepository.findHeadRevstrByProjectName(projectName))
          .thenReturn("testHead");

      // 確定
      String actual = dataBaseService.getHeadRevstr("test");
      assertEquals("testHead", actual);
    }
  }

  @Nested
  class getProjectStructure {

    @Test
    @DisplayName("測試 getProjectStructure() 每個方法的 diffCount 來自 count 查詢，沒有 diff 的方法為 0")
    void diffCountFromCountQueryTest() {
      Method withDiffs = Method.builder().methodId(100L).methodName("a()").build();
      Method withoutDiffs = Method.builder().methodId(101L).methodName("b()").build();
      Files file = Files.builder().filesId(10L).fileName("A.java").filePath("src/A.java").build();
      Files fileWithMethods = Files.builder().filesId(10L)
          .methods(List.of(withDiffs, withoutDiffs)).build();
      Project project = Project.builder().projectId(1L).projectName("p")
          .files(new ArrayList<>(List.of(file))).build();

      Mockito.when(projectRepository.findByProjectNameWithFiles("p"))
          .thenReturn(Optional.of(project));
      Mockito.when(fileRepository.findByFilesIdInWithMethods(List.of(10L)))
          .thenReturn(List.of(fileWithMethods));
      // 先建好 mock 再放進 thenReturn，避免在 stubbing 進行中又呼叫 when（UnfinishedStubbing）
      MethodDiffCount twoDiffs = methodDiffCount(100L, 2L);
      Mockito.when(diffInfoRepository.countDiffsByProjectId(1L))
          .thenReturn(List.of(twoDiffs));

      List<MethodStructureDTO> methods = dataBaseService.getProjectStructure("p")
          .getFiles().get(0).getMethods();

      assertEquals(2, methods.get(0).getDiffCount());
      assertEquals(0, methods.get(1).getDiffCount());
      // 不可為了計數逐一載入每個方法的 DiffInfo（N+1）
      Mockito.verify(diffInfoRepository, Mockito.never()).findByMethodId(Mockito.any());
    }

    private MethodDiffCount methodDiffCount(Long methodId, Long diffCount) {
      MethodDiffCount count = Mockito.mock(MethodDiffCount.class);
      Mockito.when(count.getMethodId()).thenReturn(methodId);
      Mockito.when(count.getDiffCount()).thenReturn(diffCount);
      return count;
    }
  }
}